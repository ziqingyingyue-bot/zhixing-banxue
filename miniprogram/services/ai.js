/**
 * AI 流式调用
 * 帧协议：{t:'meta'|'phase'|'delta'|'done'|'error', ...}
 * MOCK=true 走本地模拟；真实环境走 wx.request enableChunked + NDJSON 解码。
 * 请求头携带登录态、平台标识与 request_id（服务端用于额度幂等与审计）。
 */
const config = require('../config')
const auth = require('./auth')
const platform = require('../utils/platform')
const { uid } = require('../utils/id')
const { createNdjsonDecoder } = require('../utils/ndjson')
const mock = require('../mock/ai.mock')

const ERROR_TEXT = {
  QUOTA_EXCEEDED: '今日额度已用完，可明天再试',
  AI_CONTENT_RISK: '内容包含不适宜信息，请修改后再问',
  AI_UPSTREAM_ERROR: 'AI 服务暂时不可用，请稍后重试',
  AI_TIMEOUT: 'AI 响应超时，请重试',
  AI_SCENARIO_NOT_ALLOWED: '该场景暂未开放',
  AI_REQUEST_DUPLICATED: '请求重复，请稍后重试',
  AI_CONTEXT_TOO_LONG: '对话太长了，可以先开一个新话题'
}

function ask(options) {
  if (config.AI_MOCK) {
    return mock.stream(options)
  }
  return requestStream(options)
}

function normalizeError(err) {
  if (!err) return err
  if (err.code && ERROR_TEXT[err.code]) err.message = ERROR_TEXT[err.code]
  return err
}

function httpError(statusCode, data) {
  const body = (data && data.data) || data || {}
  const code = body.code || (statusCode === 429 ? 'QUOTA_EXCEEDED' : statusCode === 403 ? 'AI_FORBIDDEN' : 'AI_UPSTREAM_ERROR')
  const err = new Error(ERROR_TEXT[code] || body.message || 'AI 服务暂时不可用')
  err.code = code
  err.statusCode = statusCode
  return err
}

function requestStream(options) {
  const { question, sessionId, history, scenario, cardId, bookId, imageId, onFrame, onDone, onError } = options
  const session = auth.getSession() || {}
  const requestId = uid('req_')

  const header = {
    'content-type': 'application/json',
    'X-Client-Platform': platform.current(),
    'X-Request-Id': requestId
  }
  if (session.token) header.Authorization = 'Bearer ' + session.token

  // 状态与解码器必须在发起请求前就绪：
  // success 回调可能是同步触发的（缓存命中/立即失败），晚声明会命中 TDZ 或漏收数据。
  let finished = false
  let sawChunk = false

  const decoder = createNdjsonDecoder(frame => {
    if (!frame) return
    if (frame.t === 'done') {
      if (finished) return
      finished = true
      if (onDone) onDone(frame)
      return
    }
    if (frame.t === 'error') {
      if (finished) return
      finished = true
      const err = new Error(ERROR_TEXT[frame.code] || frame.message || 'AI 服务暂时不可用')
      err.code = frame.code || 'AI_UPSTREAM_ERROR'
      if (onError) onError(err)
      return
    }
    if (onFrame) onFrame(frame)
  })

  const task = wx.request({
    url: config.API_BASE + '/api/ai/chat',
    method: 'POST',
    timeout: config.AI.TIMEOUT,
    enableChunked: true,
    header,
    data: {
      question,
      scenario: scenario || 'qa',
      card_id: cardId || undefined,
      book_id: bookId || undefined,
      image_id: imageId || undefined,
      session_id: sessionId,
      request_id: requestId,
      history: (history || []).slice(-config.AI.CONTEXT_TURNS)
    },
    success(res) {
      if (res.statusCode !== 200) {
        const err = httpError(res.statusCode, res)
        if (onError) onError(err)
        return
      }
      // 兼容路径：部分基础库/网络环境下 enableChunked 不生效，
      // 整个响应体一次性回在 success 里，不会触发 onChunkReceived。
      // 不处理的话页面会一直停在「正在理解你的问题」，最后被当成网络问题。
      if (!sawChunk && !finished && res.data) {
        // res.data 可能是字符串，也可能是已解析的对象/ArrayBuffer，逐个兜住
        if (typeof res.data === 'string' && res.data.length) {
          decoder(res.data)
        } else if (typeof ArrayBuffer !== 'undefined' && res.data instanceof ArrayBuffer) {
          decoder(res.data)
        } else if (res.data && typeof res.data === 'object') {
          decoder(JSON.stringify(res.data) + '\n')
        }
      }
      // 走到这里还没有 done、也从未收到 chunk，说明服务端没按 NDJSON 返回
      if (!finished && !sawChunk) {
        const e = new Error('当前网络环境不支持流式返回')
        e.code = 'UNSUPPORTED'
        if (onError) onError(e)
      }
    },
    fail(err) {
      // 不要把所有失败都说成「网络不稳定」：真机最常见的是域名未加白名单、
      // 服务器连不上、请求超时。errMsg 里其实已经写明原因，这里按类翻译，
      // 并保留原文供排查，避免用户和开发者都被一句「网络问题」误导。
      const raw = String((err && (err.errMsg || err.message)) || '')
      const e = new Error(raw || '网络不稳定，请重试')
      if (/url not in domain list/i.test(raw)) {
        e.code = 'DOMAIN_BLOCKED'
      } else if (/timeout/i.test(raw)) {
        e.code = 'TIMEOUT'
      } else if (/abort/i.test(raw)) {
        e.code = 'ABORTED'
      } else {
        e.code = 'NETWORK'
      }
      e.raw = err
      e.errMsg = raw
      if (onError) onError(e)
    }
  })

  if (typeof task.onChunkReceived !== 'function') {
    // 没有 chunk 能力时不再直接判死：success 回调里会整包解析一次，
    // 只有那条路径也拿不到内容才报 UNSUPPORTED。
    return {
      abort() {
        if (finished) return
        finished = true
        try {
          task.abort()
        } catch (e) {}
        if (onDone) onDone({ aborted: true })
      }
    }
  }

  task.onChunkReceived(res => {
    sawChunk = true
    decoder(res.data)
  })

  return {
    abort() {
      if (finished) return
      finished = true
      try {
        task.abort()
      } catch (e) {}
      // 已生成内容保留在页面上，扣费以服务端结算为准
      if (onDone) onDone({ aborted: true })
    }
  }
}

module.exports = { ask, normalizeError }
