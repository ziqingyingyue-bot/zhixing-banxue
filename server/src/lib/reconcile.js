/**
 * 对账/巡检的纯函数：只做判断，不碰数据库，便于单测。
 * 调用方负责查询与告警。
 */

const MINUTE = 60 * 1000

/**
 * 超过 2 小时仍未支付的订单应关闭；超过 10 分钟仍 paying 的订单应主动查单。
 * @param {Array<{order_no:string,status:string,created_at:Date|string}>} rows
 */
function classifyStaleOrders(rows = [], now = Date.now(), { payingMs = 10 * MINUTE, closeMs = 120 * MINUTE } = {}) {
  const result = { toQuery: [], toClose: [] }
  for (const row of rows) {
    const created = new Date(row.created_at).getTime()
    if (!Number.isFinite(created)) continue
    const age = now - created
    const pending = row.status === 'created' || row.status === 'paying'
    if (row.status === 'paying' && age >= payingMs) result.toQuery.push(row.order_no)
    if (pending && age >= closeMs) result.toClose.push(row.order_no)
  }
  return result
}

/**
 * 已支付/已履约但没有有效权益的订单（发放失败或退款回收异常）。
 * rows: { order_no, status, entitlement_id }
 */
function findPaidWithoutEntitlement(rows = []) {
  return rows
    .filter((row) => ['paid', 'fulfilled'].includes(row.status) && !row.entitlement_id)
    .map((row) => row.order_no)
}

/**
 * 长时间停在 reserved 的额度流水：说明 commit/refund 中断，钱被占着。
 * rows: { id, openid, feature, created_at }
 */
function findStaleReservations(rows = [], now = Date.now(), maxAgeMs = 10 * MINUTE) {
  return rows
    .filter((row) => now - new Date(row.created_at).getTime() >= maxAgeMs)
    .map((row) => ({ id: row.id, feature: row.feature }))
}

module.exports = { classifyStaleOrders, findPaidWithoutEntitlement, findStaleReservations }
