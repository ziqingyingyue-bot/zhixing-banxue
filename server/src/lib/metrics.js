/**
 * 进程内指标：计数器 + 简单耗时统计。
 * 单实例、无外部依赖；多实例部署时由网关/云监控汇总，或把 snapshot 定时推到监控系统。
 */
const startedAt = Date.now()
const counters = new Map()
const timings = new Map()

function inc(name, n = 1) {
  if (!name) return
  counters.set(name, (counters.get(name) || 0) + n)
}

function observe(name, ms) {
  if (!name || !Number.isFinite(ms)) return
  const item = timings.get(name) || { count: 0, total: 0, max: 0 }
  item.count += 1
  item.total += ms
  if (ms > item.max) item.max = ms
  timings.set(name, item)
}

function snapshot() {
  const timingView = {}
  for (const [name, item] of timings) {
    timingView[name] = {
      count: item.count,
      avgMs: item.count ? Math.round(item.total / item.count) : 0,
      maxMs: Math.round(item.max)
    }
  }
  return {
    startedAt: new Date(startedAt).toISOString(),
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
    counters: Object.fromEntries(counters),
    timings: timingView
  }
}

function reset() {
  counters.clear()
  timings.clear()
}

module.exports = { inc, observe, snapshot, reset }
