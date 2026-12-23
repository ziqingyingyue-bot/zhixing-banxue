/**
 * DeepSeek Harness（DSH）流式适配器。
 * 假设 DSH 提供 OpenAI 兼容的 /v1/chat/completions SSE；若实际协议不同，只改这个文件。
 * Key 只在此进程内使用，绝不下发客户端。
 *
 * 端点信息可来自两处：
 * 1) 环境变量（DSH_BASE_URL / DSH_API_KEY / DSH_MODEL），生产推荐；
 * 2) 小程序「AI 设置」页保存到库里、由 services/ai-config 解密的运行时配置。
 * 传了 endpoint 就用 endpoint，否则回落到 config.dsh（保持旧行为不变）。
 */
const config = require('../config')
const { AppError, ERR } = require('../lib/errors')

/**
 * 增量 SSE 解析：处理跨 chunk 的半行。
 * @param {(event:{data?:string, done?:boolean}) => void} onEvent
 */
function createSseParser(onEvent) {
  let buffer = ''
  return function push(chunk) {
    buffer += chunk
    let index = buffer.indexOf('\n')
    while (index >= 0) {
      const line = buffer.slice(0, index).replace(/\r$/, '')
      buffer = buffer.slice(index + 1)
      index = buffer.indexOf('\n')
      if (!line || line.startsWith(':')) continue
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (!payload) continue
      if (payload === '[DONE]') {
        onEvent({ done: true })
        continue
      }
      onEvent({ data: payload })
    }
  }
}

function abortError() {
  return new AppError('AI_TIMEOUT', 'AI 响应超时，请重试', 504)
}

/**
 * 上游错误文本脱敏：把任何形似 API Key 的字符串替换掉。
 *
 * 为什么需要：OpenAI 兼容端点在不鉴权失败时，常在响应体里回显用户 Key 片段
 * （"Incorrect API key provided: sk-abc***xyz"），而这份文本可能被返回给客户端。
 * 客户"能用但看不到 Key"的承诺，不能只在页面上做，链路每一层都要拦。
 *
 * @param {string} text 上游原始文本
 * @param {string} apiKey 当前使用的 Key（精确匹配，优先替换）
 */
function sanitizeUpstreamText(text, apiKey) {
  let out = String(text || '')
  // 1) 精确替换当前 Key（含只出现一部分的情况）
  if (apiKey && apiKey.length >= 8) {
    out = out.split(apiKey).join('sk-****')
  }
  // 2) 兜底：任何 sk- 开头的长串都遮掉
  out = out.replace(/sk-[A-Za-z0-9_-]{6,}/g, 'sk-****')
  // 3) 常见变体：不带 sk- 前缀的裸 token（长度够长且像密钥）
  out = out.replace(/\b[A-Za-z0-9]{32,}\b/g, '****')
  return out
}

/**
 * 流式产出文本增量。
 * @param {{messages:Array, signal:AbortSignal, onUsage?:Function, endpoint?:object}} params
 *   endpoint 形如 { baseUrl, path, apiKey, model, temperature, maxTokens }，缺省回落 config.dsh
 * @returns {AsyncGenerator<string>}
 */
async function* streamDsh({ messages, signal, onUsage, endpoint }) {
  const ep = endpoint && endpoint.baseUrl ? endpoint : config.dsh
  const baseUrl = ep.baseUrl || config.dsh.baseUrl
  const apiKey = ep.apiKey || config.dsh.apiKey
  const model = ep.model || config.dsh.model
  const path = ep.path || config.dsh.path
  const temperature = ep.temperature === undefined ? config.dsh.temperature : ep.temperature
  const maxTokens = ep.maxTokens === undefined ? config.dsh.maxTokens : ep.maxTokens
  const reasoningEffort =
    ep.reasoningEffort === undefined ? config.dsh.reasoningEffort : ep.reasoningEffort

  if (!baseUrl || !apiKey) {
    throw new AppError('AI_UPSTREAM_ERROR', 'AI 服务未配置', 502)
  }

  // 思考参数：只在显式配置时才发送，否则用服务商默认值。
  // 实测 deepseek-flash 默认思考约 600 token 就能出正文，
  // 强行指定 reasoning_effort=low 反而想到 2000+ token，更容易把预算吃光。
  const thinkingOpts = {}
  if (reasoningEffort) {
    thinkingOpts.thinking = { type: 'enabled' }
    thinkingOpts.reasoning_effort = reasoningEffort
  }

  let response
  try {
    response = await fetch(baseUrl + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        Accept: 'text/event-stream'
      },
      body: JSON.stringify(
        Object.assign(
          {
            model,
            messages,
            stream: true,
            temperature,
            max_tokens: maxTokens
          },
          thinkingOpts
        )
      ),
      signal
    })
  } catch (err) {
    if (err && (err.name === 'AbortError' || err.code === 'ABORT_ERR')) throw abortError()
    throw new AppError('AI_UPSTREAM_ERROR', 'AI 服务暂时不可用，请稍后重试', 502)
  }

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => '')
    const message = response.status === 401 ? 'AI 服务鉴权失败' : 'AI 服务暂时不可用，请稍后重试'
    // 安全：上游报错体可能回显 Key（如 "Your api key: sk-xxx is invalid"），
    // 而 AppError.extra 会被 errorHandler 原样返回客户端。这里先脱敏再带出，
    // 只保留状态码和脱敏后的摘要，绝不让 Key 片段或内网地址漏给前端。
    const safeDetail = sanitizeUpstreamText(detail, apiKey).slice(0, 200)
    throw new AppError('AI_UPSTREAM_ERROR', message, 502, {
      status: response.status,
      detail: safeDetail || null
    })
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  const events = []
  let finished = false
  // 推理模型（deepseek-flash 等）会先吐 reasoning_content 再吐 content。
  // 思考内容不展示给学生，但必须记一下：如果最后正文为空、而思考确实产出过，
  // 说明是「输出预算被思考吃光」而不是上游故障，报错要能说清。
  let reasoningSeen = false
  let finishReason = ''
  let yieldedAny = false

  const parser = createSseParser((event) => {
    if (event.done) {
      finished = true
      return
    }
    try {
      const obj = JSON.parse(event.data)
      if (obj.usage && onUsage) onUsage(obj.usage)
      const choice = (obj.choices || [])[0] || {}
      if (choice.finish_reason) finishReason = choice.finish_reason
      const delta = choice.delta || {}
      if (delta.reasoning_content) reasoningSeen = true
      const text = delta.content || ''
      if (text) events.push(text)
    } catch (_) {
      // 忽略无法解析的保活帧
    }
  })

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      parser(decoder.decode(value, { stream: true }))
      while (events.length) {
        yieldedAny = true
        yield events.shift()
      }
      if (finished) break
    }
  } catch (err) {
    if (err && (err.name === 'AbortError' || err.code === 'ABORT_ERR')) throw abortError()
    throw new AppError('AI_UPSTREAM_ERROR', 'AI 连接中断，请重试', 502)
  } finally {
    try {
      reader.releaseLock()
    } catch (_) {}
  }

  // 正文一个字都没出来：区分「思考吃光预算」和真正的空响应，给出可操作提示
  if (!events.length && !yieldedAny && (reasoningSeen || finishReason === 'length')) {
    throw new AppError(
      'AI_OUTPUT_TRUNCATED',
      '这次题目信息量较大，AI 思考用完了输出长度但没来得及作答。请重试一次，或把图片拍得更聚焦一些（只拍题目本身）。',
      502,
      { finishReason: finishReason || 'length', reasoning: reasoningSeen }
    )
  }
}

/**
 * 连接测试：用一次最小请求确认 地址 / Key / 模型名 三者都可用。
 * 不走流式，避免小程序端等待；不重试、不熔断，失败原因原样带回去（已脱敏）。
 * @param {object} endpoint { baseUrl, path, apiKey, model }
 * @param {{timeoutMs?:number}} opts
 * @returns {Promise<{ok:boolean, latencyMs:number, model:string, reply?:string, error?:string}>}
 */
async function probeEndpoint(endpoint, opts = {}) {
  const baseUrl = String((endpoint && endpoint.baseUrl) || '').replace(/\/+$/, '')
  const apiKey = String((endpoint && endpoint.apiKey) || '')
  const model = String((endpoint && endpoint.model) || '')
  const path = (endpoint && endpoint.path) || '/v1/chat/completions'
  const timeoutMs = Math.min(30000, Math.max(3000, Number(opts.timeoutMs) || 12000))

  if (!baseUrl) return { ok: false, latencyMs: 0, model, error: '未填写接口地址' }
  if (!apiKey) return { ok: false, latencyMs: 0, model, error: '未填写 API Key' }
  if (!model) return { ok: false, latencyMs: 0, model, error: '未填写模型名' }

  const startedAt = Date.now()
  let response
  try {
    response = await fetch(baseUrl + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json'
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: '只回复两个字：可用' }],
        stream: false,
        // 推理模型的思考也占 max_tokens；给太小会出现「正文为空」
        // 但 HTTP 200 的情况，看起来像故障。64 足够它想完再答两个字。
        max_tokens: 64,
        temperature: 0
      }),
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (err) {
    const timedOut = err && (err.name === 'TimeoutError' || err.name === 'AbortError')
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      model,
      error: timedOut ? '连接超时，检查地址与网络' : `无法连接：${(err && err.message) || '网络错误'}`
    }
  }

  const latencyMs = Date.now() - startedAt
  const text = await response.text().catch(() => '')

  if (!response.ok) {
    // 401/403 说明 Key 或权限问题；404 多为路径写错；429 多为额度或频控
    const hint =
      response.status === 401 || response.status === 403
        ? 'API Key 无效或无权访问该模型'
        : response.status === 404
          ? '路径不存在，检查接口地址与补全路径'
          : response.status === 429
            ? '请求过于频繁或额度不足'
            : `上游返回 ${response.status}`
    // 上游报错体可能回显 Key 片段，统一裁掉再返回
    // 统一走 sanitizeUpstreamText，和流式路径同一套脱敏规则
    const detail = sanitizeUpstreamText(text, apiKey).slice(0, 160)
    return { ok: false, latencyMs, model, error: detail ? `${hint}（${detail}）` : hint }
  }

  let reply = ''
  try {
    const body = JSON.parse(text)
    const choice = (body.choices || [])[0] || {}
    const msg = choice.message || {}
    reply = String(msg.content || '').slice(0, 40)
    // 推理模型可能只产出 reasoning_content；只要有 finish_reason 就说明链路是通的
    if (!reply && msg.reasoning_content) reply = '（推理模型，已返回思考内容）'
    if (!reply && !choice.finish_reason) throw new Error('empty')
  } catch (_) {
    return { ok: false, latencyMs, model, error: '接口返回的不是 OpenAI 兼容格式' }
  }

  return { ok: true, latencyMs, model, reply }
}

module.exports = { streamDsh, createSseParser, probeEndpoint, sanitizeUpstreamText }
