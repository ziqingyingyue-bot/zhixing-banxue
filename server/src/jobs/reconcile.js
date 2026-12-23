/**
 * 定时任务：对账（查掉单/关超时单）、数据一致性巡检、注销到期清理。
 * 单实例内运行；多实例部署时应改为分布式锁 + 单点执行。
 */
const orders = require('../services/orders')
const deletions = require('../services/deletions')
const maintenance = require('../services/maintenance')
const images = require('../services/images')
const alerts = require('../lib/alerts')

function start({
  reconcileEveryMs = 10 * 60 * 1000,
  integrityEveryMs = 10 * 60 * 1000,
  purgeEveryMs = 60 * 60 * 1000
} = {}) {
  const safe = (name, fn) => async () => {
    try {
      const result = await fn()
      if (result && (result.scanned || result.due || result.staleOrders || result.missingEntitlements)) {
        // eslint-disable-next-line no-console
        console.log(`[jobs:${name}]`, JSON.stringify(result))
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(`[jobs:${name}]`, err.code || err.message)
      await alerts.raise('job_failed', '定时任务执行失败', { name, error: err.code || err.message })
    }
  }

  const timers = [
    setInterval(safe('reconcile', () => orders.reconcile()), reconcileEveryMs),
    setInterval(safe('integrity', () => maintenance.runIntegrityChecks()), integrityEveryMs),
    setInterval(safe('purge', () => deletions.purgeExpired(20)), purgeEveryMs),
    // 图片附件只是问答的临时附件，超过 24 小时就没用了，顺带清掉避免磁盘堆积
    setInterval(
      safe('images', () => {
        const removed = images.cleanupExpired()
        return removed ? { removed } : null
      }),
      purgeEveryMs
    )
  ]
  timers.forEach((t) => t.unref && t.unref())

  return () => timers.forEach((t) => clearInterval(t))
}

module.exports = { start }
