/**
 * 数据一致性巡检：查掉单、未发放权益、卡住的额度预扣。
 * 只读 + 告警，不自动改订单（金额相关必须人工确认）；对账任务在 orders.reconcile 里查单/关单。
 */
const db = require('../db')
const alerts = require('../lib/alerts')
const metrics = require('../lib/metrics')
const reconcile = require('../lib/reconcile')

async function safeQuery(name, sql, params = []) {
  try {
    return await db.query(sql, params)
  } catch (err) {
    metrics.inc('maintenance_query_failed_total')
    await alerts.raise('maintenance_query_failed', '巡检查询失败', { name, error: err.code || err.message })
    return null
  }
}

async function runIntegrityChecks({ now = Date.now() } = {}) {
  metrics.inc('maintenance_runs_total')

  const staleRows = await safeQuery(
    'stale_orders',
    `SELECT order_no, status, created_at FROM orders
      WHERE status IN ('created','paying') AND created_at < DATE_SUB(NOW(3), INTERVAL 10 MINUTE)
      ORDER BY created_at ASC LIMIT 200`
  )
  const stale = reconcile.classifyStaleOrders(staleRows || [], now)
  if (stale.toQuery.length || stale.toClose.length) {
    metrics.inc('orders_stale_total', stale.toQuery.length + stale.toClose.length)
    await alerts.raise('orders_stale', '存在长时间未完成的订单', {
      toQuery: stale.toQuery.slice(0, 5),
      toClose: stale.toClose.slice(0, 5)
    })
  }

  const paidRows = await safeQuery(
    'missing_entitlement',
    `SELECT o.order_no, o.status, e.id AS entitlement_id
       FROM orders o
       LEFT JOIN entitlements e ON e.order_id = o.id AND e.status = 'active'
      WHERE o.status IN ('paid','fulfilled')
      LIMIT 200`
  )
  const missing = reconcile.findPaidWithoutEntitlement(paidRows || [])
  if (missing.length) {
    metrics.inc('orders_missing_entitlement_total', missing.length)
    await alerts.raise('orders_missing_entitlement', '已支付订单缺少有效权益', { count: missing.length, orderNos: missing.slice(0, 5) })
  }

  const ledgerRows = await safeQuery(
    'stale_reservations',
    `SELECT id, feature, created_at FROM quota_ledgers
      WHERE status = 'reserved' AND created_at < DATE_SUB(NOW(3), INTERVAL 10 MINUTE)
      LIMIT 200`
  )
  const staleReservations = reconcile.findStaleReservations(ledgerRows || [], now)
  if (staleReservations.length) {
    metrics.inc('quota_reservation_stale_total', staleReservations.length)
    await alerts.raise('quota_reservation_stale', '额度预扣长时间未结算', {
      count: staleReservations.length,
      ids: staleReservations.slice(0, 5).map((item) => item.id)
    })
  }

  return {
    staleOrders: stale.toQuery.length + stale.toClose.length,
    missingEntitlements: missing.length,
    staleReservations: staleReservations.length,
    checkedAt: new Date(now).toISOString()
  }
}

module.exports = { runIntegrityChecks }
