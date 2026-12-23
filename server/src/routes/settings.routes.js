/**
 * AI 设置接口：POST/GET /api/settings/ai，POST /api/settings/ai/test
 *
 * 为什么走管理员校验：
 * Key 是全局唯一的一份，任何普通用户可以改写它，就等于可以劫持全站 AI 调用
 * （把自己的端点塞进来收走所有学生的题干）。因此写操作只允许 role='admin' 的账号。
 * 开发环境（WX_MOCK=1）为了本地演示放行普通账号，但会在响应里标明 demo=true。
 */
const express = require('express')
const config = require('../config')
const { auth } = require('../middleware/auth')
const { asyncHandler } = require('../middleware/error')
const { limiter } = require('../middleware/rate-limit')
const { AppError } = require('../lib/errors')
const aiConfig = require('../services/ai-config')
const { probeEndpoint } = require('../adapter/dsh')

const router = express.Router()

function requireAdminForWrite(req) {
  const isAdmin = req.user && req.user.role === 'admin'
  if (isAdmin) return { demo: false }
  // 仅开发环境放行，生产必须显式给账号加 admin 角色
  if (!config.isProd && config.wxMock) return { demo: true }
  throw new AppError('FORBIDDEN', '只有管理员可以修改 AI 配置', 403)
}

const testLimit = limiter({ windowMs: 60 * 1000, max: 6, scope: 'ai-settings-test' })
const saveLimit = limiter({ windowMs: 60 * 1000, max: 10, scope: 'ai-settings-save' })

router.get(
  '/ai',
  auth,
  asyncHandler(async (req, res) => {
    const runtime = await aiConfig.resolve()
    res.json({ ok: true, data: aiConfig.publicView(runtime) })
  })
)

router.post(
  '/ai',
  auth,
  saveLimit,
  asyncHandler(async (req, res) => {
    const gate = requireAdminForWrite(req)
    const saved = await aiConfig.save(req.body || {})
    res.json({ ok: true, data: { ...saved, demo: gate.demo } })
  })
)

/**
 * 连接测试：用「本次提交的值」优先，缺项回落到已保存的配置。
 * 这样用户可以「不保存先测」，测通了再保存，避免把错配置写进库。
 */
router.post(
  '/ai/test',
  auth,
  testLimit,
  asyncHandler(async (req, res) => {
    const gate = requireAdminForWrite(req)
    const body = req.body || {}
    const runtime = await aiConfig.resolve()
    const endpoint = {
      baseUrl: aiConfig.normalizeBaseUrl(body.baseUrl || runtime.baseUrl),
      path: aiConfig.normalizePath(body.path || runtime.path),
      // 前端留空表示「沿用已保存的 Key」，不要求用户每次重填
      apiKey: String(body.apiKey || '').trim() || runtime.apiKey,
      model: String(body.model || runtime.model || '').trim()
    }
    aiConfig.assertUsable(endpoint)

    const result = await probeEndpoint(endpoint, { timeoutMs: 12000 })
    await aiConfig.recordProbe(result)
    res.json({ ok: true, data: { ...result, demo: gate.demo, hint: aiConfig.maskSecret(endpoint.apiKey) } })
  })
)

module.exports = router

/**
 * 用户自带 Key（BYOK）路由：挂在 /api/settings/my-ai
 *
 * 与上面的全局配置不同，这里每个用户都能读写自己的配置，不需要 admin。
 * 启用自己的 Key 后，调 AI 不扣平台额度（成本由用户承担）。
 */
const myRouter = express.Router()

myRouter.get(
  '/ai',
  auth,
  asyncHandler(async (req, res) => {
    res.json({ ok: true, data: await aiConfig.publicUserView(req.openid) })
  })
)

myRouter.post(
  '/ai',
  auth,
  saveLimit,
  asyncHandler(async (req, res) => {
    res.json({ ok: true, data: await aiConfig.saveUser(req.openid, req.body || {}) })
  })
)

myRouter.delete(
  '/ai',
  auth,
  saveLimit,
  asyncHandler(async (req, res) => {
    res.json({ ok: true, data: await aiConfig.clearUser(req.openid) })
  })
)

/** 连接测试：优先用本次提交的值，留空则沿用该用户已保存的 Key */
myRouter.post(
  '/ai/test',
  auth,
  testLimit,
  asyncHandler(async (req, res) => {
    const body = req.body || {}
    const own = await aiConfig.resolveUser(req.openid)
    const saved = await aiConfig.publicUserView(req.openid)
    const endpoint = {
      baseUrl: aiConfig.normalizeBaseUrl(body.baseUrl || (own && own.baseUrl) || saved.baseUrl),
      path: aiConfig.normalizePath(body.path || (own && own.path) || saved.path),
      apiKey: String(body.apiKey || '').trim() || (own && own.apiKey) || '',
      model: String(body.model || (own && own.model) || saved.model || '').trim()
    }
    aiConfig.assertUsable(endpoint)

    const result = await probeEndpoint(endpoint, { timeoutMs: 12000 })
    await aiConfig.recordProbe(result, 'user_ai_endpoints', 'openid = ?', [req.openid])
    res.json({ ok: true, data: { ...result, hint: aiConfig.maskSecret(endpoint.apiKey) } })
  })
)

module.exports.myRouter = myRouter
