/**
 * Express 应用装配。
 * 注意：/api/pay 必须挂在 express.json 之前，回调需要原始 body 验签。
 */
const express = require('express')
const config = require('./config')
const db = require('./db')
const pkg = require('../package.json')
const metrics = require('./lib/metrics')
const alerts = require('./lib/alerts')
const aiBreaker = require('./lib/ai-breaker')
const payRoutes = require('./routes/pay.routes')
const authRoutes = require('./routes/auth.routes')
const accountRoutes = require('./routes/account.routes')
const productRoutes = require('./routes/products.routes')
const { router: orderRoutes } = require('./routes/orders.routes')
const meRoutes = require('./routes/me.routes')
const aiRoutes = require('./routes/ai.routes')
const mistakesRoutes = require('./routes/mistakes.routes')
const syncRoutes = require('./routes/sync.routes')
const inviteRoutes = require('./routes/invite.routes')
const settingsRoutes = require('./routes/settings.routes')
const imagesRoutes = require('./routes/images.routes')
const uiRoutes = require('./routes/ui.routes')
const { notFound, errorHandler } = require('./middleware/error')

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', config.trustProxy)

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  next()
})

// 指标：所有请求的计数、状态码分档与耗时
app.use((req, res, next) => {
  const startedAt = process.hrtime.bigint()
  res.on('finish', () => {
    metrics.inc('http_requests_total')
    metrics.inc(`http_status_${Math.floor(res.statusCode / 100)}xx_total`)
    const ms = Number(process.hrtime.bigint() - startedAt) / 1e6
    metrics.observe('http_request_ms', ms)
  })
  next()
})

app.use('/api/pay', payRoutes)
// 图片上传走 base64，2MB 图片编码后约 2.7MB，需要比全局更大的 body 上限，
// 因此单独挂载解析器，不放松其他接口的限制。
app.use('/api/images', express.json({ limit: '4mb' }), imagesRoutes)
app.use(express.json({ limit: '1mb' }))

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    data: {
      status: 'up',
      env: config.isProd ? 'production' : 'development',
      version: pkg.version,
      time: new Date().toISOString(),
      uptimeSec: metrics.snapshot().uptimeSec,
      circuit: aiBreaker.snapshot()
    }
  })
})

/**
 * 就绪探针：数据库不可用返回 503，供云托管/负载均衡摘流。
 * 只检查 SELECT 1，不做慢查询。
 */
app.get('/api/ready', async (req, res) => {
  let timer = null
  try {
    await Promise.race([
      db.query('SELECT 1 AS ok'),
      new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('readiness timeout')), config.readinessTimeoutMs)
        timer.unref && timer.unref()
      })
    ])
    res.json({ ok: true, data: { status: 'ready', db: 'up', circuit: aiBreaker.snapshot() } })
  } catch (err) {
    metrics.inc('readiness_fail_total')
    alerts.raise('db_down', '就绪检查失败：数据库不可用', { error: err.code || err.message }).catch(() => {})
    res.status(503).json({ ok: false, code: 'NOT_READY', message: '服务尚未就绪' })
  } finally {
    if (timer) clearTimeout(timer)
  }
})

/**
 * 指标接口：必须配置 METRICS_TOKEN 且带 x-metrics-token 头，否则 404/401。
 * 不返回任何用户数据、题干或手机号。
 */
app.get('/api/metrics', (req, res) => {
  if (!config.metrics.token) return res.status(404).json({ ok: false, code: 'NOT_FOUND', message: '接口不存在' })
  const provided = req.get('x-metrics-token') || ''
  if (provided !== config.metrics.token) {
    return res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: '无权访问' })
  }
  res.json({
    ok: true,
    data: {
      metrics: metrics.snapshot(),
      circuit: { ai: aiBreaker.snapshot() },
      alerts: alerts.recent(20)
    }
  })
})

app.use('/api/auth', authRoutes)
app.use('/api/me', accountRoutes)
app.use('/api/me', meRoutes)
app.use('/api/products', productRoutes)
app.use('/api/orders', orderRoutes)
app.use('/api/ai', aiRoutes)
app.use('/api/mistakes', mistakesRoutes)
app.use('/api/sync', syncRoutes)
app.use('/api/invite', inviteRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/settings/my-ai', settingsRoutes.myRouter)
// 注意：/api/images 已在上面用 4mb 解析器挂载，这里不要重复挂
// 网页版答疑页（静态 HTML，内部自己调 /api/ai/chat 流式接口）
app.use('/ui', uiRoutes)

app.use(notFound)
app.use(errorHandler)

module.exports = app
