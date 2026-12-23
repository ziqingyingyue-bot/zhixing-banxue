/**
 * 邀请接口：查看自己的邀请码 / 绑定邀请码。
 * 不发佣金、不做多级；奖励是 AI 次数（entitlements kind=pack）。
 */
const express = require('express')
const { asyncHandler } = require('../middleware/error')
const { auth, requireFormal } = require('../middleware/auth')
const { limiter } = require('../middleware/rate-limit')
const invite = require('../services/invite')

const router = express.Router()

router.get(
  '/me',
  auth,
  asyncHandler(async (req, res) => {
    const data = await invite.info(req.openid)
    res.json({ ok: true, data })
  })
)

router.post(
  '/bind',
  auth,
  requireFormal,
  limiter({ scope: 'invite-bind', windowMs: 60 * 1000, max: 10, keyOf: (req) => req.openid || req.ip }),
  asyncHandler(async (req, res) => {
    const body = req.body || {}
    const data = await invite.bind(req.openid, body.code)
    res.json({ ok: true, data })
  })
)

module.exports = router
