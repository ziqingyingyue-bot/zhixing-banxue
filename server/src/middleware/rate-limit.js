/**
 * 极简内存限频：单实例足够，云托管多实例时需换 Redis/网关限频。
 * 键 = 路由 + IP（+ 用户维度可选），固定窗口。
 */
const metrics = require('../lib/metrics')

const buckets = new Map()

function limiter({ windowMs = 60 * 1000, max = 30, scope = 'default', keyOf = null } = {}) {
  return function rateLimit(req, res, next) {
    const key = `${scope}:${keyOf ? keyOf(req) : req.ip || 'unknown'}`
    const now = Date.now()
    let bucket = buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs }
      buckets.set(key, bucket)
    }
    bucket.count += 1
    if (bucket.count > max) {
      metrics.inc('rate_limited_total')
      res.setHeader('Retry-After', Math.ceil((bucket.resetAt - now) / 1000))
      return next(Object.assign(new Error('操作太频繁，请稍后再试'), { code: 'RATE_LIMITED', status: 429 }))
    }
    next()
  }
}

// 定期清理，避免长进程内存增长
setInterval(() => {
  const now = Date.now()
  for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key)
}, 5 * 60 * 1000).unref()

module.exports = { limiter }
