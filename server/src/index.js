/**
 * 服务入口：启动 HTTP 与定时任务。
 */
const app = require('./app')
const config = require('./config')
const db = require('./db')
const jobs = require('./jobs/reconcile')

const server = app.listen(config.port, () => {
  // eslint-disable-next-line no-console
  console.log(`[zhixing] listening on :${config.port} (${config.isProd ? 'production' : 'development'})`)
})

const stopJobs = jobs.start()

let closing = false
async function shutdown(signal) {
  if (closing) return
  closing = true
  // eslint-disable-next-line no-console
  console.log(`[zhixing] ${signal} received, shutting down`)
  stopJobs()
  server.close(async () => {
    await db.close().catch(() => {})
    process.exit(0)
  })
  setTimeout(() => process.exit(1), 10 * 1000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
