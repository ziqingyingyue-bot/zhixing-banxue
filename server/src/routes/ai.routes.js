/**
 * AI 流式接口：POST /api/ai/chat
 * 帧协议（NDJSON，每行一个 JSON）：
 *   {t:'meta', requestId, scenario, model}
 *   {t:'phase', text}
 *   {t:'delta', text}
 *   {t:'done', usage:{input,output,total}}
 *   {t:'error', code, message}
 *
 * 顺序：鉴权 → 限频 → 参数校验 → 输入审核 → 权益校验 → 额度预扣
 *      → 流式生成 → 逐帧本地审核 → 输出审核 → 提交额度 → done
 * 任何失败都会结算额度：未交付返还，已交付提交；全程只结算一次。
 */
const express = require('express')
const crypto = require('crypto')
const config = require('../config')
const db = require('../db')
const { auth } = require('../middleware/auth')
const { limiter } = require('../middleware/rate-limit')
const { asyncHandler } = require('../middleware/error')
const { AppError, fail } = require('../lib/errors')
const prompts = require('../lib/prompts')
const moderation = require('../lib/moderation')
const { checkText, scanLocal } = moderation
const { streamDsh } = require('../adapter/dsh')
// PHASES 只用于「正在理解问题」这类进度提示，不是回答内容，因此保留
const { PHASES } = require('../adapter/mock')
const metrics = require('../lib/metrics')
const alerts = require('../lib/alerts')
const aiBreaker = require('../lib/ai-breaker')
const entitlements = require('../services/entitlements')
const quota = require('../services/quota')
const aiConfig = require('../services/ai-config')
const images = require('../services/images')
const cards = require('../content/cards')
const books = require('../content/books')
const { isVisionModel } = require('../lib/vision')

const router = express.Router()

const REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/

function writeFrame(res, frame) {
  if (res.writableEnded || res.destroyed) return
  try {
    res.write(JSON.stringify(frame) + '\n')
  } catch (_) {
    /* 客户端已断开，忽略写入失败 */
  }
}

function maskOpenid(openid) {
  return crypto.createHash('sha256').update(String(openid || '')).digest('hex').slice(0, 16)
}

async function logUsage(entry) {
  try {
    await db.query(
      `INSERT INTO ai_usage_logs
         (openid, request_id, scenario, model, tokens_in, tokens_out, latency_ms, status, error_code,
          quota_cost, input_hash, input_len)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE status = VALUES(status), error_code = VALUES(error_code),
         tokens_out = VALUES(tokens_out), latency_ms = VALUES(latency_ms)`,
      [
        entry.openid,
        entry.requestId,
        entry.scenario,
        entry.model,
        entry.tokensIn,
        entry.tokensOut,
        entry.latencyMs,
        entry.status,
        entry.errorCode || null,
        entry.quotaCost,
        entry.inputHash,
        entry.inputLen
      ]
    )
  } catch (err) {
    // 日志失败不影响主链路；不打印题干
    console.error('[ai] usage log failed:', err.message)
  }
}

router.post(
  '/chat',
  limiter({ scope: 'ai-ip', windowMs: 60 * 1000, max: config.ai.perIpPerMin }),
  auth,
  limiter({
    scope: 'ai-user',
    windowMs: 60 * 1000,
    max: config.ai.perUserPerMin,
    keyOf: (req) => req.openid || req.ip || 'unknown'
  }),
  asyncHandler(async (req, res) => {
    const body = req.body || {}
    const scenario = body.scenario || 'qa'
    if (!prompts.isScenario(scenario)) throw fail('AI_SCENARIO_NOT_ALLOWED')
    metrics.inc('ai_requests_total')

    // 图片附件（可选）：先读回图片，再看当前模型能不能看图。
    // 不能看图就明确报错，绝不把图片丢给文本模型换回一句「我看不到图片」。
    // 注意顺序：图片要在「问题非空」校验之前解析 —— 只发图不发文字也是合法输入。
    let imagePayload = null
    if (body.image_id) {
      const img = images.readById(body.image_id)
      if (!img) throw fail('INVALID_PARAM', '图片不存在或已过期，请重新拍摄')
      imagePayload = img
    }

    const question = String(body.question || '').trim()
    // 有图片时允许文字为空（题干在图里）；既没文字也没图才报错
    if (question.length > config.ai.maxQuestionChars) throw fail('AI_INVALID_INPUT')
    if (!question && !imagePayload) throw fail('AI_INVALID_INPUT')

    const requestId = String(body.request_id || '')
    if (!REQUEST_ID_RE.test(requestId)) throw fail('INVALID_PARAM', '缺少合法的 request_id')

    const history = Array.isArray(body.history) ? body.history : []
    if (history.length > config.ai.maxHistoryTurns * 2) throw fail('AI_CONTEXT_TOO_LONG')

    // 红色卡片场景：资料由服务端按 card_id 取，客户端自带的 context 一律忽略
    let context = ''
    if (scenario === 'card' || scenario === 'card_deep') {
      const card = cards.getCard(body.card_id)
      if (!card) throw fail('AI_INVALID_INPUT', '卡片不存在或已下线')
      context = cards.buildContext(card, { deep: scenario === 'card_deep' })
    }

    // 红色书库场景：按 book_id 取元数据、目录与摘录，客户端不自带正文
    if (scenario === 'book' || scenario === 'book_thread') {
      const book = books.getBook(body.book_id)
      if (!book) throw fail('AI_INVALID_INPUT', '书籍不存在或已下线')
      context = books.buildContext(book, { deep: scenario === 'book_thread' })
    }

    // 客户端传来的 context 一律忽略：红色/书库资料只能由服务端注入
    const inputCheck = await checkText(question, { openid: req.openid, scene: scenario })
    if (!inputCheck.ok) {
      throw new AppError('AI_CONTENT_RISK', '内容包含不适宜信息，请修改后再问', 400, {
        degraded: !!inputCheck.degraded
      })
    }

    const feature = prompts.featureOf(scenario)

    // 先看用户是否配了自己的 Key：
    // 用自己的 Key 时成本由用户承担，平台没有付出，因此不校验也不扣平台额度。
    const userEndpoint = await aiConfig.resolveUser(req.openid)

    let access = null
    if (!userEndpoint) {
      access = await entitlements.checkFeature(req.openid, feature, { formal: !!req.user.formal_at })
      if (!access.allowed) {
        if (access.source === 'none' && access.limit === null) {
          throw new AppError('QUOTA_EXCEEDED', '该功能为增值功能', 403)
        }
        throw new AppError('QUOTA_EXCEEDED', access.remaining === 0 ? '今日额度已用完' : '额度不足', 429, {
          feature,
          remaining: access.remaining
        })
      }
    }

    // 熔断：冷却期内直接快速失败，避免打满额度预扣和上游连接
    if (!aiBreaker.allow()) {
      metrics.inc('ai_circuit_rejected_total')
      const snap = aiBreaker.snapshot()
      alerts
        .raise('ai_circuit_open', 'AI 熔断中，拒绝新请求', { retryAfterMs: snap.retryAfterMs })
        .catch(() => {})
      throw new AppError('AI_UPSTREAM_ERROR', 'AI 服务正在恢复，请稍后重试', 503, {
        retryAfterMs: snap.retryAfterMs,
        circuit: 'open'
      })
    }

    // 会员走共用 token 池：按实际消耗事后记账，不做按次预扣。
    // 免费用户与次数包仍走原来的 reserve/commit 按次模型。
    const useTokenPool = !!access && access.source === 'vip' && access.unit === 'token'

    // 自带 Key 时不建额度流水（不预留、不结算）；会员走池时同样没有按次流水
    const ledger =
      userEndpoint || useTokenPool
        ? { ledgerId: null, duplicate: false, skipped: true }
        : await quota.reserve({
            openid: req.openid,
            feature,
            access,
            requestId,
            scenario
          })
    if (ledger.duplicate) throw fail('AI_REQUEST_DUPLICATED')

    // 端点优先级：用户自带 Key > 环境变量 > 全局库配置；都没有则明确报错。
    // 不再静默回落到本地模板：假 AI 内容混在真实回答里，用户分不清哪句是模型说的，
    // 宁可给一条「未配置」的明确提示，也不输出看起来像 AI 的固定文案。
    const runtime = userEndpoint
      ? { ...userEndpoint, enabled: true, source: 'user' }
      : await aiConfig.resolve()

    if (!runtime.enabled) {
      // 额度已预扣，这里必须返还，否则用户为一次「没发生的调用」付了次数
      await quota.refund(ledger.ledgerId, 'ai_not_configured').catch(() => {})
      metrics.inc('ai_not_configured_total')
      throw new AppError(
        'AI_NOT_CONFIGURED',
        'AI 服务尚未接入：请在「我的 → AI 端点设置」填写 API Key，或联系管理员配置平台 Key',
        503
      )
    }

    // 带图片但当前模型看不了图：明确拒绝并退还额度。
    // 把图丢给纯文本模型只会得到「我看不到图片」，那是假答案，不能这么干。
    if (imagePayload && !isVisionModel(runtime.model)) {
      await quota.refund(ledger.ledgerId, 'vision_unsupported').catch(() => {})
      metrics.inc('ai_vision_unsupported_total')
      throw new AppError(
        'AI_VISION_UNSUPPORTED',
        `当前模型 ${runtime.model} 不支持看图。请在「AI 端点设置」把模型改为支持视觉的（如 deepseek-flash），或改用文字描述题目。`,
        400
      )
    }

    // ── 进入流式响应 ──────────────────────────────────────────
    res.status(200)
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('X-Accel-Buffering', 'no')
    res.setHeader('X-Request-Id', requestId)
    if (typeof res.flushHeaders === 'function') res.flushHeaders()

    const model = runtime.enabled ? runtime.model : 'mock-guided-v1'
    const startedAt = Date.now()
    const messages = prompts.buildMessages({
      scenario,
      question,
      history,
      context,
      maxTurns: config.ai.maxHistoryTurns,
      maxChars: config.ai.maxHistoryChars,
      image: imagePayload
    })

    writeFrame(res, { t: 'meta', requestId, scenario, model, feature })
    writeFrame(res, { t: 'phase', text: PHASES[scenario] || '正在思考' })

    const controller = new AbortController()
    let clientGone = false
    let delivered = ''
    let settled = false
    let blocked = false
    let adapterError = null
    let usage = null

    const settle = async (kind, reason) => {
      if (settled) return
      settled = true
      // 自带 Key：没有额度流水，无需结算
      if (!ledger.ledgerId) return
      try {
        if (kind === 'refund') await quota.refund(ledger.ledgerId, reason || 'no_delivery')
        else await quota.commit(ledger.ledgerId)
      } catch (err) {
        console.error('[ai] settle failed:', err.code || err.message)
      }
    }

    // 自带 Key 时平台不消耗额度，日志里如实记 0
    const quotaCostOf = (deliveredText) => (ledger.ledgerId ? (deliveredText ? 1 : 0) : 0)

    const estIn = () => prompts.estimateTokens(messages.map((m) => m.content).join('\n'))
    const estOut = () => prompts.estimateTokens(delivered)

    /**
     * 会员共用池记账：按实际（或估算）消耗累加。
     * 只有走池的请求才记；自带 Key 与按次模型都不记。
     * 记账失败不阻断响应——不能因为记账出错就让用户拿不到答案。
     */
    const chargePool = async (tokensIn, tokensOut) => {
      if (!useTokenPool) return 0
      try {
        const r = await quota.chargeTokens(req.openid, (tokensIn || 0) + (tokensOut || 0))
        metrics.inc('ai_token_charged_total')
        return r.charged
      } catch (err) {
        metrics.inc('ai_token_charge_failed_total')
        return 0
      }
    }

    let firstTimer = setTimeout(() => controller.abort(), config.ai.firstTokenMs)
    let idleTimer = null
    const totalTimer = setTimeout(() => controller.abort(), config.ai.totalMs)
    const armIdle = () => {
      if (idleTimer) clearTimeout(idleTimer)
      idleTimer = setTimeout(() => controller.abort(), config.ai.idleMs)
    }
    const clearTimers = () => {
      clearTimeout(firstTimer)
      if (idleTimer) clearTimeout(idleTimer)
      clearTimeout(totalTimer)
    }

    res.on('close', () => {
      if (!res.writableEnded) {
        clientGone = true
        controller.abort()
      }
    })

    // 只走真实上游；未配置在前面已明确报错，这里不再有 mock 分支
    const iterator = streamDsh({
      messages,
      signal: controller.signal,
      onUsage: (u) => (usage = u),
      endpoint: runtime
    })

    try {
      while (!clientGone) {
        const { value, done } = await iterator.next()
        if (done) break
        if (!value) continue
        clearTimeout(firstTimer)
        armIdle()

        if (scanLocal(value).blocked) {
          blocked = true
          controller.abort()
          break
        }
        delivered += value
        writeFrame(res, { t: 'delta', text: value })
      }
    } catch (err) {
      adapterError = err
    }

    clearTimers()

    // 上游无异常但一个字都没产出：按失败处理，返还额度
    if (!clientGone && !blocked && !adapterError && !delivered) {
      adapterError = Object.assign(new Error('AI 未返回内容，请稍后重试'), { code: 'AI_UPSTREAM_ERROR' })
    }

    if (clientGone) {
      metrics.inc('ai_client_closed_total')
      await settle(delivered ? 'commit' : 'refund', 'client_closed')
      await chargePool(estIn(), estOut())
      await logUsage({
        openid: req.openid,
        requestId,
        scenario,
        model,
        tokensIn: prompts.estimateTokens(messages.map((m) => m.content).join('\n')),
        tokensOut: prompts.estimateTokens(delivered),
        latencyMs: Date.now() - startedAt,
        status: delivered ? 'fallback' : 'error',
        errorCode: 'CLIENT_CLOSED',
        quotaCost: quotaCostOf(delivered),
        inputHash: crypto.createHash('sha256').update(question).digest('hex'),
        inputLen: question.length
      })
      return
    }

    if (blocked) {
      metrics.inc('ai_blocked_total')
      await settle('refund', 'content_risk')
      await chargePool(estIn(), estOut())
      writeFrame(res, { t: 'error', code: 'AI_CONTENT_RISK', message: '内容包含不适宜信息，已停止生成' })
      res.end()
      await logUsage({
        openid: req.openid,
        requestId,
        scenario,
        model,
        tokensIn: prompts.estimateTokens(messages.map((m) => m.content).join('\n')),
        tokensOut: prompts.estimateTokens(delivered),
        latencyMs: Date.now() - startedAt,
        status: 'blocked',
        errorCode: 'CONTENT_RISK',
        quotaCost: 0,
        inputHash: crypto.createHash('sha256').update(question).digest('hex'),
        inputLen: question.length
      })
      return
    }

    if (adapterError) {
      const code = adapterError.code || 'AI_UPSTREAM_ERROR'
      const message = adapterError.message || 'AI 服务暂时不可用，请稍后重试'
      metrics.inc(code === 'AI_TIMEOUT' ? 'ai_timeout_total' : 'ai_error_total')
      aiBreaker.failure()
      alerts
        .raise('ai_upstream_error', 'AI 上游调用失败', {
          code,
          scenario,
          breaker: aiBreaker.snapshot()
        })
        .catch(() => {})
      await settle(delivered ? 'commit' : 'refund', 'upstream_error')
      await chargePool(estIn(), estOut())
      writeFrame(res, { t: 'error', code, message })
      res.end()
      await logUsage({
        openid: req.openid,
        requestId,
        scenario,
        model,
        tokensIn: prompts.estimateTokens(messages.map((m) => m.content).join('\n')),
        tokensOut: prompts.estimateTokens(delivered),
        latencyMs: Date.now() - startedAt,
        status: delivered ? 'fallback' : 'error',
        errorCode: code,
        quotaCost: quotaCostOf(delivered),
        inputHash: crypto.createHash('sha256').update(question).digest('hex'),
        inputLen: question.length
      })
      return
    }

    // 输出审核：本地词表 +（生产）msgSecCheck
    const outputCheck = await checkText(delivered, { openid: req.openid, scene: scenario })
    if (!outputCheck.ok) {
      metrics.inc('ai_blocked_total')
      await settle('refund', 'content_risk')
      await chargePool(estIn(), estOut())
      writeFrame(res, { t: 'error', code: 'AI_CONTENT_RISK', message: '内容包含不适宜信息，已停止生成' })
      res.end()
      await logUsage({
        openid: req.openid,
        requestId,
        scenario,
        model,
        tokensIn: prompts.estimateTokens(messages.map((m) => m.content).join('\n')),
        tokensOut: prompts.estimateTokens(delivered),
        latencyMs: Date.now() - startedAt,
        status: 'blocked',
        errorCode: 'CONTENT_RISK_OUTPUT',
        quotaCost: 0,
        inputHash: crypto.createHash('sha256').update(question).digest('hex'),
        inputLen: question.length
      })
      return
    }

    await settle('commit')
    aiBreaker.success()
    metrics.inc('ai_ok_total')
    const tokensIn = usage && usage.prompt_tokens ? usage.prompt_tokens : estIn()
    const tokensOut = usage && usage.completion_tokens ? usage.completion_tokens : estOut()
    // 先记账再回 done 帧：前端拿到剩余量时已经是扣完之后的数字
    await chargePool(tokensIn, tokensOut)
    writeFrame(res, { t: 'done', usage: { input: tokensIn, output: tokensOut, total: tokensIn + tokensOut } })
    res.end()

    await logUsage({
      openid: req.openid,
      requestId,
      scenario,
      model,
      tokensIn,
      tokensOut,
      latencyMs: Date.now() - startedAt,
      status: 'ok',
      errorCode: null,
      quotaCost: quotaCostOf(delivered),
      inputHash: crypto.createHash('sha256').update(question).digest('hex'),
      inputLen: question.length
    })
  })
)

module.exports = router
module.exports.maskOpenid = maskOpenid
