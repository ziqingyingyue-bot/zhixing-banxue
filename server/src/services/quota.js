/**
 * 额度预扣：先占位再调用 AI，成功提交、失败返还。
 * 幂等键 request_id 由客户端生成；同一 request_id 重复请求返回同一条流水，不会二次扣减。
 * 规则：
 * - free/vip 走 quotas 行（reserved +1），提交时 reserved-1/used+1；
 * - pack 走 entitlements（used +1），退款时 used-1；
 * - 未交付（no_delivery）才允许返还。
 */
const db = require('../db')
const { AppError, ERR } = require('../lib/errors')

async function reserve({ openid, feature, access, requestId, scenario }) {
  return db.tx(async (conn) => {
    const [dup] = await conn.execute('SELECT id, status FROM quota_ledgers WHERE request_id = ? LIMIT 1', [requestId])
    if (dup.length) {
      return { ledgerId: dup[0].id, duplicate: true, status: dup[0].status, source: access.source }
    }

    let quotaId = null
    let entitlementId = null

    if (access.source === 'free' || access.source === 'vip') {
      const period = access.period || 'day'
      const key = require('../lib/features').periodKey(period)
      await conn.execute(
        `INSERT IGNORE INTO quotas (openid, feature, period_type, period_key, total, used, reserved)
         VALUES (?, ?, ?, ?, ?, 0, 0)`,
        [openid, feature, period, key, access.limit || 0]
      )
      await conn.execute(
        `UPDATE quotas SET total = GREATEST(total, ?)
          WHERE openid = ? AND feature = ? AND period_type = ? AND period_key = ?`,
        [access.limit || 0, openid, feature, period, key]
      )
      const [upd] = await conn.execute(
        `UPDATE quotas SET reserved = reserved + 1
          WHERE openid = ? AND feature = ? AND period_type = ? AND period_key = ?
            AND used + reserved < total`,
        [openid, feature, period, key]
      )
      if (!upd.affectedRows) throw new AppError('QUOTA_EXCEEDED', '今日额度已用完', 429)
      const [rows] = await conn.execute(
        'SELECT id FROM quotas WHERE openid = ? AND feature = ? AND period_type = ? AND period_key = ? LIMIT 1',
        [openid, feature, period, key]
      )
      quotaId = rows[0].id
    } else if (access.source === 'pack') {
      const [packs] = await conn.execute(
        `SELECT id FROM entitlements
          WHERE openid = ? AND kind = 'pack' AND feature = ? AND status = 'active'
            AND used < total AND valid_to > NOW()
          ORDER BY valid_to ASC LIMIT 1`,
        [openid, feature]
      )
      if (!packs.length) throw new AppError('QUOTA_EXCEEDED', '次数包已用完或已过期', 429)
      entitlementId = packs[0].id
      const [upd] = await conn.execute('UPDATE entitlements SET used = used + 1 WHERE id = ? AND used < total', [
        entitlementId
      ])
      if (!upd.affectedRows) throw new AppError('QUOTA_EXCEEDED', '次数包已用完', 429)
    } else {
      throw new AppError('QUOTA_EXCEEDED', '该功能需要会员或次数包', 403)
    }

    const [ins] = await conn.execute(
      `INSERT INTO quota_ledgers
         (request_id, openid, feature, source, amount, status, quota_id, entitlement_id, scenario)
       VALUES (?, ?, ?, ?, 1, 'reserved', ?, ?, ?)`,
      [requestId, openid, feature, access.source, quotaId, entitlementId, scenario || null]
    )
    return { ledgerId: ins.insertId, quotaId, entitlementId, source: access.source, duplicate: false }
  })
}

async function commit(ledgerId) {
  return db.tx(async (conn) => {
    const [rows] = await conn.execute('SELECT * FROM quota_ledgers WHERE id = ? LIMIT 1 FOR UPDATE', [ledgerId])
    const ledger = rows[0]
    if (!ledger) throw new AppError('LEDGER_NOT_FOUND', '额度流水不存在', 404)
    if (ledger.status === 'committed') return { status: 'committed', duplicate: true }
    if (ledger.status === 'refunded') return { status: 'refunded', duplicate: true }

    if (ledger.quota_id) {
      await conn.execute(
        'UPDATE quotas SET reserved = GREATEST(reserved - 1, 0), used = used + 1 WHERE id = ?',
        [ledger.quota_id]
      )
    }
    await conn.execute("UPDATE quota_ledgers SET status = 'committed', settled_at = NOW() WHERE id = ?", [ledgerId])
    return { status: 'committed' }
  })
}

async function refund(ledgerId, reason) {
  return db.tx(async (conn) => {
    const [rows] = await conn.execute('SELECT * FROM quota_ledgers WHERE id = ? LIMIT 1 FOR UPDATE', [ledgerId])
    const ledger = rows[0]
    if (!ledger) throw new AppError('LEDGER_NOT_FOUND', '额度流水不存在', 404)
    if (ledger.status === 'refunded') return { status: 'refunded', duplicate: true }

    if (ledger.quota_id) {
      if (ledger.status === 'reserved') {
        await conn.execute('UPDATE quotas SET reserved = GREATEST(reserved - 1, 0) WHERE id = ?', [ledger.quota_id])
      } else if (ledger.status === 'committed') {
        await conn.execute('UPDATE quotas SET used = GREATEST(used - 1, 0) WHERE id = ?', [ledger.quota_id])
      }
    } else if (ledger.entitlement_id) {
      await conn.execute('UPDATE entitlements SET used = GREATEST(used - 1, 0) WHERE id = ?', [ledger.entitlement_id])
    }

    await conn.execute("UPDATE quota_ledgers SET status = 'refunded', reason = ?, settled_at = NOW() WHERE id = ?", [
      reason || 'no_delivery',
      ledgerId
    ])
    return { status: 'refunded' }
  })
}

/**
 * 会员共用 token 池记账：按实际消耗累加。
 *
 * 与 reserve/commit 的区别：token 数在调用前不可知，无法预扣，只能事后按实际扣。
 * 代价是并发请求理论上可以小幅超发（多个请求同时看到剩余量>0 就都放行），
 * 因此这在设计上是「软限额」；上限为 21 万/天，超发幅度受单次响应长度约束，可接受。
 *
 * @param {string} openid
 * @param {number} tokens 本次实际消耗（input+output）
 * @returns {Promise<{charged:number, used:number, limit:number}>}
 */
async function chargeTokens(openid, tokens) {
  const amount = Math.max(0, Math.floor(Number(tokens) || 0))
  if (!amount) return { charged: 0, used: 0, limit: 0 }

  const { FEATURES, periodKey } = require('../lib/features')
  const limit = (FEATURES.ai_tokens.vip && FEATURES.ai_tokens.vip.limit) || 0
  const key = periodKey('day')

  await db.query(
    `INSERT IGNORE INTO quotas (openid, feature, period_type, period_key, total, used, reserved)
     VALUES (?, 'ai_tokens', 'day', ?, ?, 0, 0)`,
    [openid, key, limit]
  )
  await db.query(
    `UPDATE quotas SET used = used + ?, total = GREATEST(total, ?)
      WHERE openid = ? AND feature = 'ai_tokens' AND period_type = 'day' AND period_key = ?`,
    [amount, limit, openid, key]
  )

  const rows = await db.query(
    `SELECT used FROM quotas
      WHERE openid = ? AND feature = 'ai_tokens' AND period_type = 'day' AND period_key = ? LIMIT 1`,
    [openid, key]
  )
  return { charged: amount, used: Number((rows[0] && rows[0].used) || 0), limit }
}

module.exports = { reserve, commit, refund, chargeTokens }
