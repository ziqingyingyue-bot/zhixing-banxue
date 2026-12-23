/**
 * 统一错误处理与异步包装。响应格式固定为 {ok:false, code, message, extra}。
 */
const { AppError } = require('../lib/errors')
const metrics = require('../lib/metrics')
const alerts = require('../lib/alerts')

/**
 * 需要按「服务不可用」而非「程序错误」对待的数据库错误码。
 * ECONNREFUSED / ENOTFOUND 等来自 mysql2 首次建连失败，
 * ER_* 里的连接类错误来自连接池耗尽或连接被中断。
 */
const DB_DOWN_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'PROTOCOL_CONNECTION_LOST',
  'ER_CON_COUNT_ERROR',
  'ER_NO_SUCH_TABLE'
])

function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next)
  }
}

function notFound(req, res) {
  res.status(404).json({ ok: false, code: 'NOT_FOUND', message: '接口不存在' })
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status || 400).json({
      ok: false,
      code: err.code,
      message: err.message,
      extra: err.extra || undefined
    })
  }
  if (err && err.code === 'ORDER_STATE_CONFLICT') {
    return res.status(409).json({ ok: false, code: 'ORDER_STATE_CONFLICT', message: err.message })
  }
  if (err && (err.code === 'RATE_LIMITED' || err.status === 429)) {
    return res.status(429).json({ ok: false, code: 'RATE_LIMITED', message: '操作太频繁，请稍后再试' })
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ ok: false, code: 'INVALID_PARAM', message: '请求体不是合法 JSON' })
  }
  // 请求体超过 express.json({limit}) 上限：属于客户端问题，不能报 500
  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    metrics.inc('request_too_large_total')
    return res.status(413).json({ ok: false, code: 'PAYLOAD_TOO_LARGE', message: '请求内容过大' })
  }
  // 数据库不可用：返回 503 而不是 500，负载均衡与客户端都能按「稍后重试」处理
  if (err && DB_DOWN_CODES.has(err.code)) {
    metrics.inc('db_unavailable_total')
    alerts.raise('db_down', '业务请求遇到数据库不可用', { code: err.code, path: req.originalUrl }).catch(() => {})
    return res.status(503).json({ ok: false, code: 'DB_UNAVAILABLE', message: '服务暂时不可用，请稍后再试' })
  }
  // eslint-disable-next-line no-console
  console.error('[unhandled]', req.method, req.originalUrl, err && (err.stack || err.message))
  metrics.inc('unhandled_error_total')
  return res.status(500).json({ ok: false, code: 'INTERNAL_ERROR', message: '服务暂时不可用，请稍后再试' })
}

module.exports = { asyncHandler, notFound, errorHandler }
