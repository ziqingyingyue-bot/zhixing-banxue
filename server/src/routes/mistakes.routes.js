/**
 * 错题解析：POST /api/mistakes/analyze
 *
 * 为什么单独开一个接口而不是复用 /api/ai/chat：
 * 错题解析要的是「固定四段结构 + 可存库的结构化结果」，不是长文本对话。
 * 这里让服务端做三件事：注入 mistake 场景的 system prompt、把模型输出解析成结构、
 * 解析不出来时返回明确的 fallback 标记（前端仍显示三步自检，但会标明「非 AI 生成」）。
 *
 * 额度按 features.mistake_deep 计（免费每周 1 次试读，会员每天 20 次）。
 * 结构：{ 错因, 关键一步, 知识溯源, 前置知识 } 四段由 prompts.mistake 规定。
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
const { streamDsh } = require('../adapter/dsh')
const aiBreaker = require('../lib/ai-breaker')
const metrics = require('../lib/metrics')
const entitlements = require('../services/entitlements')
const quota = require('../services/quota')
const aiConfig = require('../services/ai-config')

const router = express.Router()
const REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/

const SECTION_KEYS = {
  错因: 'cause',
  关键一步: 'keyStep',
  知识溯源: 'knowledge',
  前置知识: 'prerequisite',
  // v0.9.8 起要求给完整解法；缺这一段会让整段解析失败
  参考答案: 'answer'
}

/**
 * 把模型输出的四段中文文本解析成结构化结果。
 * 容忍这些写法：`错因：`、`**错因**：`、`**【错因】**：`、`## 错因`、`【错因】`、`「错因」`。
 * 解析不到的段落留空，由调用方决定是否回落。
 *
 * 注意：标签两侧的括号有四种常见形态（**、【】、「」、##），
 * 少认一种就会把整段内容判为「解析失败」，前端只能回落到自检模板 —— 这种失败很隐蔽。
 */
function parseAnalysis(text) {
  const src = String(text || '').replace(/\r/g, '')
  const result = { cause: '', keyStep: '', knowledge: '', prerequisite: '', raw: src.trim() }
  const labels = Object.keys(SECTION_KEYS).join('|')
  // 前缀：可选的行首标记（# 标题、- 列表、> 引用、* 强调）
  // 左括号：** / 【 / 「 / 无；右括号：** / 】 / 」 / 无；冒号可有可无
  const OPEN = '(?:\\*\\*|【|「)?'
  const CLOSE = '(?:\\*\\*|】|」)?'
  const re = new RegExp(
    `(?:^|\\n)[ \\t>\\-*#]*\\s*${OPEN}\\s*(${labels})\\s*${CLOSE}\\s*${CLOSE}[ \\t]*[:：]?[ \\t]*`,
    'g'
  )
  const marks = []
  let m
  while ((m = re.exec(src))) {
    // 零宽匹配保护：避免空串反复命中同一位置
    if (m[0].length === 0) {
      re.lastIndex += 1
      continue
    }
    // 同时记住标签起点与正文起点：
    // 用 labelStart 切上一段的结尾，否则下一段的标签文字会被吞进上一段。
    marks.push({
      label: m[1],
      labelStart: m.index,
      bodyStart: m.index + m[0].length
    })
  }
  for (let i = 0; i < marks.length; i += 1) {
    // 本段正文到「下一个标签的起点」为止，不含下一个标签
    const end = i + 1 < marks.length ? marks[i + 1].labelStart : src.length
    const body = src.slice(marks[i].bodyStart, end).trim()
    result[SECTION_KEYS[marks[i].label]] = body
  }
  return result
}

/** 至少要能认出主体段落，才算解析成功 */
function isUsable(analysis) {
  return !!(analysis.cause || analysis.keyStep)
}

function hashText(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex')
}

router.post(
  '/analyze',
  auth,
  limiter({ scope: 'mistake-analyze', windowMs: 60 * 1000, max: 20, keyOf: (req) => req.openid || req.ip }),
  asyncHandler(async (req, res) => {
    const body = req.body || {}
    const stem = String(body.stem || '').trim()
    if (stem.length < 2 || stem.length > config.ai.maxQuestionChars) {
      throw fail('AI_INVALID_INPUT', '请填写完整的题目文字后再解析')
    }
    const requestId = String(body.request_id || '')
    const rid = REQUEST_ID_RE.test(requestId) ? requestId : `mz_${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`

    const question = [
      `题目：${stem}`,
      body.subject ? `学科：${body.subject}` : '',
      body.errorType ? `我判断的错因：${body.errorType}` : '',
      body.userAnswer ? `我当时的答案：${body.userAnswer}` : ''
    ]
      .filter(Boolean)
      .join('\n')

    const inputCheck = await moderation.checkText(question, { openid: req.openid, scene: 'mistake' })
    if (!inputCheck.ok) {
      throw new AppError('AI_CONTENT_RISK', '内容包含不适宜信息，请修改后再试', 400, {
        degraded: !!inputCheck.degraded
      })
    }

    const feature = prompts.featureOf('mistake')

    // 自带 Key 的判定要放在额度校验之前：用自己的人 Key 不占平台额度，
    // 否则免费用户每周 1 次的试读会被无谓卡住。
    const userEndpoint = await aiConfig.resolveUser(req.openid)

    let access = null
    if (!userEndpoint) {
      access = await entitlements.checkFeature(req.openid, feature, { formal: !!req.user.formal_at })
      if (!access.allowed) {
        throw new AppError('QUOTA_EXCEEDED', access.remaining === 0 ? '今日解析额度已用完' : '额度不足', 429, {
          feature,
          remaining: access.remaining
        })
      }
    }

    // 会员走共用 token 池（按实际消耗事后记账）；免费用户走每周试读的按次模型
    const useTokenPool = !!access && access.source === 'vip' && access.unit === 'token'

    if (!aiBreaker.allow()) {
      metrics.inc('ai_circuit_rejected_total')
      const snap = aiBreaker.snapshot()
      throw new AppError('AI_UPSTREAM_ERROR', 'AI 服务正在恢复，请稍后重试', 503, { retryAfterMs: snap.retryAfterMs })
    }

    // 自带 Key 不建额度流水
    const ledger =
      userEndpoint || useTokenPool
        ? { ledgerId: null, duplicate: false, skipped: true }
        : await quota.reserve({ openid: req.openid, feature, access, requestId: rid, scenario: 'mistake' })
    if (ledger.duplicate) throw fail('AI_REQUEST_DUPLICATED')

    const runtime = userEndpoint ? { ...userEndpoint, enabled: true, source: 'user' } : await aiConfig.resolve()

    // 未接入 AI 时明确报错，不输出本地固定模板冒充 AI 结果
    if (!runtime.enabled) {
      await quota.refund(ledger.ledgerId, 'ai_not_configured').catch(() => {})
      metrics.inc('ai_not_configured_total')
      throw new AppError(
        'AI_NOT_CONFIGURED',
        'AI 服务尚未接入：请在「我的 → AI 端点设置」填写 API Key，或联系管理员配置平台 Key',
        503
      )
    }

    const messages = prompts.buildMessages({
      scenario: 'mistake',
      question,
      history: [],
      context: '',
      maxTurns: 1,
      maxChars: 0
    })

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), config.ai.totalMs)
    let text = ''
    let failed = null
    let usage = null

    try {
      // 只走真实上游，不再回落本地模板（未配置已在上方明确报错）
      const iterator = streamDsh({
        messages,
        signal: controller.signal,
        endpoint: runtime,
        onUsage: (u) => {
          usage = u
        }
      })
      for await (const chunk of iterator) {
        if (chunk) text += chunk
      }
    } catch (err) {
      failed = err
    } finally {
      clearTimeout(timer)
    }

    const settle = async (kind, reason) => {
      // 自带 Key 没有额度流水，无需结算
      if (!ledger.ledgerId) return
      try {
        if (kind === 'refund') await quota.refund(ledger.ledgerId, reason)
        else await quota.commit(ledger.ledgerId)
      } catch (err) {
        console.error('[mistake] settle failed:', err.code || err.message)
      }
    }

    // 会员共用池：按实际消耗记账。错题解析只发一次非流式响应，token 数在结束时才可知。
    const chargePool = async () => {
      if (!useTokenPool) return 0
      const tokensIn =
        (usage && usage.prompt_tokens) || prompts.estimateTokens(messages.map((m) => m.content).join('\n'))
      const tokensOut = (usage && usage.completion_tokens) || prompts.estimateTokens(text)
      try {
        const r = await quota.chargeTokens(req.openid, tokensIn + tokensOut)
        metrics.inc('ai_token_charged_total')
        return r.charged
      } catch (err) {
        metrics.inc('ai_token_charge_failed_total')
        return 0
      }
    }

    if (failed) {
      aiBreaker.failure()
      await settle('refund', 'upstream_error')
      metrics.inc('ai_error_total')
      throw new AppError('AI_UPSTREAM_ERROR', '解析服务暂时不可用，已保留你的题目，可稍后重试', 502)
    }

    const outputCheck = await moderation.checkText(text, { openid: req.openid, scene: 'mistake' })
    if (!outputCheck.ok) {
      await settle('refund', 'content_risk')
      await chargePool()
      throw new AppError('AI_CONTENT_RISK', '生成内容未通过安全校验，请调整题目描述后重试', 400)
    }

    const analysis = parseAnalysis(text)
    aiBreaker.success()
    metrics.inc('ai_ok_total')

    if (!isUsable(analysis)) {
      // 模型答歪了不扣额度，前端回落到三步自检并标记非 AI 生成
      await settle('refund', 'unparsable_output')
      await chargePool()
      res.json({
        ok: true,
        data: {
          generated: false,
          reason: 'UNPARSABLE_OUTPUT',
          analysis: null,
          source: runtime.enabled ? 'ai' : 'mock',
          requestId: rid
        }
      })
      return
    }

    await settle('commit', null)
    await chargePool()
    res.json({
      ok: true,
      data: {
        generated: true,
        analysis,
        source: runtime.enabled ? 'ai' : 'mock',
        model: runtime.enabled ? runtime.model : 'mock-guided-v1',
        requestId: rid
      }
    })

    // 只记摘要，不落题干原文
    try {
      await db.query(
        `INSERT INTO ai_usage_logs
           (openid, request_id, scenario, model, tokens_in, tokens_out, latency_ms, status, error_code,
            quota_cost, input_hash, input_len)
         VALUES (?, ?, 'mistake', ?, ?, ?, ?, 'ok', NULL, 1, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status)`,
        [
          req.openid,
          rid,
          runtime.enabled ? runtime.model : 'mock-guided-v1',
          prompts.estimateTokens(messages.map((m) => m.content).join('\n')),
          prompts.estimateTokens(text),
          0,
          hashText(stem),
          stem.length
        ]
      )
    } catch (err) {
      console.error('[mistake] usage log failed:', err.message)
    }
  })
)

module.exports = router
module.exports.parseAnalysis = parseAnalysis
