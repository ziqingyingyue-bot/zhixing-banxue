/**
 * 权益：会员、次数包、额度视图、下单发放与退款回收。
 * 所有写操作都在调用方事务里执行（grant/revoke），查询可复用同一连接。
 */
const db = require('../db')
const { FEATURES, resolveAccess, periodKey } = require('../lib/features')
const { AppError, ERR } = require('../lib/errors')

async function run(conn, sql, params = []) {
  if (conn) {
    const [rows] = await conn.execute(sql, params)
    return rows
  }
  return db.query(sql, params)
}

async function getVip(openid, conn) {
  const rows = await run(
    conn,
    `SELECT * FROM entitlements
      WHERE openid = ? AND kind = 'monthly' AND status = 'active'
        AND valid_from <= NOW() AND valid_to > NOW()
      ORDER BY valid_to DESC LIMIT 1`,
    [openid]
  )
  return rows[0] || null
}

async function getPackRemaining(openid, feature, conn) {
  const rows = await run(
    conn,
    `SELECT COALESCE(SUM(total - used), 0) AS remaining
       FROM entitlements
      WHERE openid = ? AND kind = 'pack' AND feature = ? AND status = 'active' AND valid_to > NOW()`,
    [openid, feature]
  )
  return Number(rows[0] && rows[0].remaining) || 0
}

/** 当前周期已用次数（免费与会员共用同一 quota 行，按周期分别计数） */
async function getUsed(openid, feature, periodType, conn) {
  const rows = await run(
    conn,
    `SELECT used, reserved, total FROM quotas
      WHERE openid = ? AND feature = ? AND period_type = ? AND period_key = ?
      LIMIT 1`,
    [openid, feature, periodType, periodKey(periodType)]
  )
  const row = rows[0]
  return { used: row ? row.used : 0, reserved: row ? row.reserved : 0, total: row ? row.total : 0 }
}

/**
 * 会员共用 token 池的当日用量与剩余。
 * 池的记账在 quotas 表里用 feature='ai_tokens' 单独一行，unit 为 token。
 */
async function getTokenPool(openid, conn) {
  const limit = (FEATURES.ai_tokens.vip && FEATURES.ai_tokens.vip.limit) || 0
  const { used, reserved } = await getUsed(openid, 'ai_tokens', 'day', conn)
  return {
    limit,
    used,
    reserved,
    remaining: Math.max(0, limit - used - reserved)
  }
}

/**
 * 组合出某个 feature 的访问状态。
 * @returns 与 resolveAccess 同结构，外加 vip / packRemaining / periodKey / tokenPool
 */
async function checkFeature(openid, feature, { formal = false, conn = null, vip = null } = {}) {
  const rule = FEATURES[feature]
  if (!rule) throw new AppError('UNKNOWN_FEATURE', `未知权益项：${feature}`, 400)
  const vipRow = vip !== null ? vip : await getVip(openid, conn)
  const vipActive = !!vipRow
  const packRemaining = rule.pack ? await getPackRemaining(openid, feature, conn) : 0

  const quotaRule = vipActive && rule.vip && typeof rule.vip === 'object' ? rule.vip : rule.free
  const period = quotaRule && quotaRule.period ? quotaRule.period : null
  const usage = period ? await getUsed(openid, feature, period, conn) : { used: 0 }

  // 走共用池的功能要额外读一次池的用量（每页一次 overview 也只在少数功能上触发）
  let tokenPool = null
  if (vipActive && rule.vip === 'token_pool') {
    tokenPool = await getTokenPool(openid, conn)
  }

  const access = resolveAccess(feature, {
    vipActive,
    formal,
    packRemaining,
    usage: { free: usage.used, vip: usage.used },
    tokenRemaining: tokenPool ? tokenPool.remaining : 0
  })
  return {
    ...access,
    vipActive,
    vipValidTo: vipRow ? vipRow.valid_to : null,
    packRemaining,
    used: usage.used,
    reserved: usage.reserved || 0,
    tokenPool
  }
}

/** 订单发放：订阅延长会员，次数包写入权益行。必须在订单已置 paid 后、同一事务内调用。 */
async function grantOrder(conn, order) {
  const snapshot = typeof order.product_snapshot === 'string' ? JSON.parse(order.product_snapshot) : order.product_snapshot
  if (!snapshot) throw new AppError('ORDER_INVALID', '订单商品快照缺失', 500)

  if (snapshot.kind === 'monthly') {
    const days = Number(snapshot.durationDays || 30)
    const [active] = await conn.execute(
      `SELECT id FROM entitlements
        WHERE openid = ? AND kind = 'monthly' AND status = 'active' AND valid_to > NOW()
        ORDER BY valid_to DESC LIMIT 1 FOR UPDATE`,
      [order.openid]
    )
    if (active.length) {
      await conn.execute(
        'UPDATE entitlements SET valid_to = DATE_ADD(GREATEST(valid_to, NOW()), INTERVAL ? DAY), updated_at = NOW() WHERE id = ?',
        [days, active[0].id]
      )
    } else {
      await conn.execute(
        `INSERT INTO entitlements (openid, kind, feature, total, used, valid_from, valid_to, order_id, status)
         VALUES (?, 'monthly', 'all', 0, 0, NOW(), DATE_ADD(NOW(), INTERVAL ? DAY), ?, 'active')`,
        [order.openid, days, order.id]
      )
    }
    return { kind: 'monthly', days }
  }

  if (snapshot.kind === 'pack') {
    const feature = snapshot.feature
    const quota = Number(snapshot.quotaAmount || 0)
    if (!FEATURES[feature] || quota <= 0) throw new AppError('ORDER_INVALID', '商品快照不合法', 500)
    const days = Number(snapshot.durationDays || 365)
    await conn.execute(
      `INSERT INTO entitlements (openid, kind, feature, total, used, valid_from, valid_to, order_id, status)
       VALUES (?, 'pack', ?, ?, 0, NOW(), DATE_ADD(NOW(), INTERVAL ? DAY), ?, 'active')`,
      [order.openid, feature, quota, days, order.id]
    )
    return { kind: 'pack', feature, quota, days }
  }

  throw new AppError('ORDER_INVALID', `未知商品类型：${snapshot.kind}`, 500)
}

/** 退款成功后的回收：会员立即失效，次数包作废（已用部分按退款政策人工处理） */
async function revokeOrder(conn, orderId) {
  await conn.execute(
    "UPDATE entitlements SET status = 'revoked', valid_to = LEAST(valid_to, NOW()), updated_at = NOW() WHERE order_id = ? AND status = 'active'",
    [orderId]
  )
}

/** 额度总览：给「我的」页展示，不参与放行 */
async function quotaOverview(openid, formal) {
  const vip = await getVip(openid)
  const items = []
  for (const [feature, rule] of Object.entries(FEATURES)) {
    const access = await checkFeature(openid, feature, { formal, vip })
    items.push({
      feature,
      label: rule.label,
      allowed: access.allowed,
      source: access.source,
      limit: access.limit,
      used: access.used,
      remaining: access.remaining,
      period: access.period,
      unit: access.unit || 'count',
      packRemaining: access.packRemaining,
      trial: !!access.trial,
      preview: !!access.preview
    })
  }
  // 会员共用池单独给出，前端据此显示「今日 AI 用量 9.0 万 / 21 万 token」
  const tokenPool = await getTokenPool(openid)
  return {
    vip: vip
      ? { active: true, validTo: vip.valid_to, kind: vip.kind }
      : { active: false, validTo: null, kind: null },
    tokenPool,
    items
  }
}

module.exports = {
  getVip,
  getPackRemaining,
  getUsed,
  getTokenPool,
  checkFeature,
  grantOrder,
  revokeOrder,
  quotaOverview
}
