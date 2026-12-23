/**
 * 账号接口：静默登录、手机号绑定（一键 / 手动短信）、退出。
 * 所有接口返回 { ok, data } / { ok:false, code, message }。
 */
const express = require('express')
const crypto = require('crypto')
const db = require('../db')
const config = require('../config')
const { asyncHandler } = require('../middleware/error')
const { auth } = require('../middleware/auth')
const { limiter } = require('../middleware/rate-limit')
const { AppError, ERR } = require('../lib/errors')
const { hashPhone, sha256 } = require('../lib/crypto')
const wechat = require('../services/wechat')
const users = require('../services/users')
const sms = require('../services/sms')

const router = express.Router()

function normalizePhone(input) {
  const digits = String(input || '').replace(/\D/g, '')
  if (!/^1[3-9]\d{9}$/.test(digits)) throw new AppError('INVALID_PARAM', '手机号格式不正确', 400)
  return digits
}

const loginLimit = limiter({ windowMs: 60 * 1000, max: 30, scope: 'login' })
const sendLimit = limiter({
  windowMs: 10 * 60 * 1000,
  max: 3,
  scope: 'sms',
  keyOf: (req) => `${req.ip}:${String((req.body && req.body.phone) || '').slice(-4)}`
})
const bindLimit = limiter({ windowMs: 10 * 60 * 1000, max: 10, scope: 'bind' })

async function verifySmsCode(phone, scene, code) {
  if (!/^\d{4,6}$/.test(String(code || ''))) throw new AppError('SMS_CODE_INVALID', '验证码格式不正确', 400)
  const phoneHash = hashPhone(phone)
  const row = await db.queryOne(
    `SELECT id, code_hash FROM sms_codes
      WHERE phone_hash = ? AND scene = ? AND used = 0 AND expires_at > NOW()
      ORDER BY id DESC LIMIT 1`,
    [phoneHash, scene]
  )
  if (!row || row.code_hash !== sha256(`${phone}:${code}`)) {
    throw new AppError('SMS_CODE_INVALID', '验证码错误或已过期', 400)
  }
  await db.query('UPDATE sms_codes SET used = 1, used_at = NOW() WHERE id = ?', [row.id])
}

router.post(
  '/login',
  loginLimit,
  asyncHandler(async (req, res) => {
    const { code, deviceId } = req.body || {}
    if (!code) throw new AppError('INVALID_PARAM', '缺少微信登录 code', 400)
    const session = await wechat.code2Session(code, deviceId)
    if (!session.openid) throw new AppError('AUTH_REQUIRED', '微信登录失败，请重试', 401)
    const result = await users.silentLogin({
      openid: session.openid,
      unionid: session.unionid,
      deviceId,
      ip: req.ip,
      userAgent: req.headers['user-agent']
    })
    res.json({ ok: true, data: result })
  })
)

router.post(
  '/phone/send-code',
  sendLimit,
  asyncHandler(async (req, res) => {
    const phone = normalizePhone(req.body && req.body.phone)
    const scene = ['bind', 'delete'].includes(req.body.scene) ? req.body.scene : 'bind'
    const phoneHash = hashPhone(phone)
    const recent = await db.queryOne(
      'SELECT id FROM sms_codes WHERE phone_hash = ? AND scene = ? AND created_at > DATE_SUB(NOW(), INTERVAL 60 SECOND) LIMIT 1',
      [phoneHash, scene]
    )
    if (recent) throw new AppError('SMS_TOO_FREQUENT', '验证码已发送，请稍后再试', 429)

    // 开发 mock 通道必须用固定 devCode，否则下发给客户端的码与入库 hash 不一致，
    // 绑定手机号永远返回 SMS_CODE_INVALID（真实网关下仍用随机码）。
    const mockSms = !config.isProd && config.sms.provider === 'mock'
    const code = mockSms ? config.sms.devCode : String(crypto.randomInt(100000, 999999))
    await sms.send(phone, code, scene)
    await db.query('UPDATE sms_codes SET used = 1 WHERE phone_hash = ? AND used = 0', [phoneHash])
    await db.query(
      `INSERT INTO sms_codes (phone_hash, scene, code_hash, expires_at)
       VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 5 MINUTE))`,
      [phoneHash, scene, sha256(`${phone}:${code}`)]
    )
    res.json({
      ok: true,
      data: {
        sent: true,
        // 仅本地 mock 短信返回，生产环境必须由短信网关真实下发
        devCode: mockSms ? config.sms.devCode : undefined
      }
    })
  })
)

router.post(
  '/bind-phone',
  auth,
  bindLimit,
  asyncHandler(async (req, res) => {
    const { getPhoneCode, phone, smsCode, deviceId } = req.body || {}
    let realPhone

    if (getPhoneCode) {
      realPhone = await wechat.getPhoneNumber(getPhoneCode)
    } else if (phone && smsCode) {
      realPhone = normalizePhone(phone)
      await verifySmsCode(realPhone, 'bind', smsCode)
    } else {
      throw new AppError('INVALID_PARAM', '缺少手机号授权或验证码', 400)
    }

    const { user, merged } = await users.bindPhone(req.user, realPhone)
    const token = await users.issueToken(user, { deviceId, ip: req.ip })
    res.json({
      ok: true,
      data: { token, merged, user: users.publicUser(user) }
    })
  })
)

router.get(
  '/session',
  auth,
  asyncHandler(async (req, res) => {
    const user = await users.findById(req.user.id)
    res.json({ ok: true, data: { user: users.publicUser(user) } })
  })
)

router.post(
  '/logout',
  auth,
  asyncHandler(async (req, res) => {
    await db.query('UPDATE auth_tokens SET revoked_at = NOW() WHERE id = ?', [req.auth.tokenId])
    res.json({ ok: true, data: { loggedOut: true } })
  })
)

module.exports = router
