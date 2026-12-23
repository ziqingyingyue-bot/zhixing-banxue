/**
 * 图片附件接口：POST /api/images
 *
 * 前端把拍照/相册选的图压缩后转 base64 提交（不用 multipart，避免引入 multer 依赖）。
 * 返回 { id }，随后调 /api/ai/chat 时带上 image_id。
 *
 * 为什么单独一个接口而不是塞进 /api/ai/chat：
 * 上传和问答的生命周期不同 —— 用户可以重拍、可以只传不看，分开更好控制体积与清理。
 */
const express = require('express')
const crypto = require('crypto')
const { auth } = require('../middleware/auth')
const { limiter } = require('../middleware/rate-limit')
const { asyncHandler } = require('../middleware/error')
const images = require('../services/images')
const entitlements = require('../services/entitlements')
const quota = require('../services/quota')

const router = express.Router()

// 真机上传失败时，控制台是唯一的证据来源：
// 有没有到、多大、属于谁、结果如何，都打出来。线上应降级为 debug 级别。
function logUpload(stage, req, extra) {
  const size = (() => {
    const raw = (req.body && (req.body.image || req.body.base64)) || ''
    return raw ? Math.round((String(raw).length * 3) / 4 / 1024) + 'KB' : '0KB'
  })()
  // eslint-disable-next-line no-console
  console.log(
    `[upload:${stage}] ip=${req.ip} openid=${req.openid ? String(req.openid).slice(0, 12) : '-'} body=${size}`,
    extra ? JSON.stringify(extra) : ''
  )
}

const uploadLimit = limiter({
  scope: 'image-upload',
  windowMs: 60 * 1000,
  max: 30,
  keyOf: (req) => req.openid || req.ip
})

router.use((req, res, next) => {
  logUpload('in', req)
  const t0 = Date.now()
  res.on('finish', () => {
    logUpload('out', req, { status: res.statusCode, ms: Date.now() - t0 })
  })
  next()
})

router.post(
  '/',
  auth,
  uploadLimit,
  asyncHandler(async (req, res) => {
    const body = req.body || {}
    // 兼容两种入参：{ image: 'data:image/jpeg;base64,...' } 或 { base64, mime }
    const payload = body.image || body.base64 || ''
    if (!payload) {
      logUpload('empty', req)
      res.status(400).json({ ok: false, code: 'INVALID_PARAM', message: '缺少图片内容' })
      return
    }

    // 拍照录题额度：免费 5 次/天，会员走共用 token 池（此处只放行，不扣 token）。
    // 校验在存盘之前——额度不够不该先把图片写进磁盘。
    const access = await entitlements.checkFeature(req.openid, 'image_quota', {
      formal: !!req.user.formal_at
    })
    if (!access.allowed) {
      logUpload('quota', req, { source: access.source, remaining: access.remaining })
      const message =
        access.source === 'none' && access.limit === null
          ? '拍照录题为会员功能'
          : '今日拍照额度已用完（5 次/天），明天再来或改用文字提问'
      res.status(429).json({ ok: false, code: 'QUOTA_EXCEEDED', message, extra: { feature: 'image_quota' } })
      return
    }

    // 免费用户的拍照按次计入 image_quota；会员不计次（走 token 池）
    let remainingAfter = access.remaining
    if (access.source === 'free') {
      const ledger = await quota.reserve({
        openid: req.openid,
        feature: 'image_quota',
        access,
        requestId: 'img_' + crypto.randomBytes(8).toString('hex'),
        scenario: 'image'
      })
      await quota.commit(ledger.ledgerId)
      // access.remaining 是本次扣减前的值，回给前端要减掉这一次
      remainingAfter = Math.max(0, (access.remaining || 0) - 1)
    }

    const saved = images.save(payload)
    res.status(201).json({ ok: true, data: Object.assign({}, saved, { quotaRemaining: remainingAfter }) })
  })
)

module.exports = router
