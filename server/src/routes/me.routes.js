/**
 * 「我的」聚合接口：权益/额度总览。
 */
const express = require('express')
const { asyncHandler } = require('../middleware/error')
const { auth } = require('../middleware/auth')
const entitlements = require('../services/entitlements')

const router = express.Router()

router.get(
  '/entitlements',
  auth,
  asyncHandler(async (req, res) => {
    const data = await entitlements.quotaOverview(req.openid, !!req.user.formal_at)
    res.json({ ok: true, data })
  })
)

router.get(
  '/quotas',
  auth,
  asyncHandler(async (req, res) => {
    const data = await entitlements.quotaOverview(req.openid, !!req.user.formal_at)
    res.json({ ok: true, data: { vip: data.vip, items: data.items } })
  })
)

module.exports = router
