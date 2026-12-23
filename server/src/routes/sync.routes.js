/**
 * 学习数据云同步接口。
 * 仅正式账号且具备 cloud_sync 权益（会员）可调用；限频 60 次/分/用户。
 */
const express = require('express')
const { asyncHandler } = require('../middleware/error')
const { auth } = require('../middleware/auth')
const { requireFeature } = require('../middleware/feature')
const { limiter } = require('../middleware/rate-limit')
const sync = require('../services/sync')

const router = express.Router()

const guard = [
  auth,
  requireFeature('cloud_sync'),
  limiter({ scope: 'sync', windowMs: 60 * 1000, max: 60, keyOf: (req) => req.openid || req.ip })
]

router.get(
  '/state',
  ...guard,
  asyncHandler(async (req, res) => {
    const data = await sync.state(req.openid)
    res.json({ ok: true, data })
  })
)

router.get(
  '/pull',
  ...guard,
  asyncHandler(async (req, res) => {
    const data = await sync.pull(req.openid, {
      since: req.query.since,
      limit: req.query.limit
    })
    res.json({ ok: true, data })
  })
)

router.post(
  '/push',
  ...guard,
  asyncHandler(async (req, res) => {
    const body = req.body || {}
    const data = await sync.push(req.openid, body.items)
    res.json({ ok: true, data })
  })
)

module.exports = router
