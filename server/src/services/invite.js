/**
 * 邀请归因：一人一码，被邀请人需正式账号；双方仅得 AI 次数，不发佣金、不做多级。
 * 防刷：一人只能绑定一次；不能自邀；邀请码只由服务端生成。
 */
const db = require('../db')
const config = require('../config')
const { AppError } = require('../lib/errors')
const { newInviteCode, normalizeCode, maskOpenid } = require('../lib/invite')

async function getOrCreateCode(openid) {
  const existing = await db.queryOne('SELECT code FROM invite_codes WHERE openid = ? LIMIT 1', [openid])
  if (existing) return existing.code

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = newInviteCode()
    try {
      await db.query('INSERT INTO invite_codes (openid, code) VALUES (?, ?)', [openid, code])
      return code
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        const again = await db.queryOne('SELECT code FROM invite_codes WHERE openid = ? LIMIT 1', [openid])
        if (again) return again.code
        continue
      }
      throw err
    }
  }
  throw new AppError('INVITE_INVALID', '邀请码生成失败，请稍后再试', 500)
}

async function info(openid) {
  const code = await getOrCreateCode(openid)
  const row = await db.queryOne(
    'SELECT COUNT(*) AS total FROM invite_relations WHERE inviter_openid = ?',
    [openid]
  )
  return {
    code,
    invited: Number((row && row.total) || 0),
    rewardQuota: config.invite.rewardQuota,
    rewardDays: config.invite.rewardDays
  }
}

/**
 * 绑定邀请码。
 * 前置：调用方已通过 auth + requireFormal（bind 路由上做）。
 */
async function bind(openid, rawCode) {
  const code = normalizeCode(rawCode)
  if (!code) throw new AppError('INVITE_INVALID', '邀请码格式不正确', 400)

  const user = await db.queryOne('SELECT openid, status, formal_at FROM users WHERE openid = ? LIMIT 1', [openid])
  if (!user || !user.formal_at) throw new AppError('FORBIDDEN', '绑定手机号后才能填写邀请码', 403)

  const inviter = await db.queryOne(
    `SELECT u.openid
       FROM invite_codes c
       JOIN users u ON u.openid = c.openid
      WHERE c.code = ? AND c.status = 'active' AND u.status = 'formal'
      LIMIT 1`,
    [code]
  )
  if (!inviter) throw new AppError('INVITE_INVALID', '邀请码不存在或已失效', 400)
  if (inviter.openid === openid) throw new AppError('INVITE_SELF', '不能填写自己的邀请码', 400)

  const existing = await db.queryOne('SELECT id FROM invite_relations WHERE invitee_openid = ? LIMIT 1', [openid])
  if (existing) throw new AppError('INVITE_ALREADY_BOUND', '已经填写过邀请码', 409)

  const reward = config.invite.rewardQuota
  const days = config.invite.rewardDays

  await db.tx(async (conn) => {
    try {
      await conn.execute(
        `INSERT INTO invite_relations
           (inviter_openid, invitee_openid, code, inviter_reward, invitee_reward)
         VALUES (?, ?, ?, ?, ?)`,
        [inviter.openid, openid, code, reward, reward]
      )
    } catch (err) {
      // 并发下两个请求都通过了上面的预检查，唯一键负责兜底；这里转成业务错误，
      // 否则用户会看到 500（且事务已回滚，不会重复发奖）
      if (err && err.code === 'ER_DUP_ENTRY') {
        throw new AppError('INVITE_ALREADY_BOUND', '已经填写过邀请码', 409)
      }
      throw err
    }

    for (const target of [inviter.openid, openid]) {
      await conn.execute(
        `INSERT INTO entitlements
           (openid, order_id, kind, feature, total, used, valid_from, valid_to, status)
         VALUES (?, NULL, 'pack', 'ai_chat', ?, 0, NOW(), DATE_ADD(NOW(), INTERVAL ? DAY), 'active')`,
        [target, reward, days]
      )
    }

    await conn.execute('UPDATE invite_relations SET reward_granted = 1 WHERE invitee_openid = ?', [openid])
  })

  return { rewardQuota: reward, rewardDays: days, inviter: maskOpenid(inviter.openid) }
}

module.exports = { info, bind, getOrCreateCode }
