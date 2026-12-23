const test = require('node:test')
const assert = require('node:assert/strict')
const metrics = require('../src/lib/metrics')

test('计数器累加并按名称导出', () => {
  metrics.reset()
  metrics.inc('ai_requests_total')
  metrics.inc('ai_requests_total', 2)
  metrics.inc('pay_notify_failed_total')
  const snap = metrics.snapshot()
  assert.equal(snap.counters.ai_requests_total, 3)
  assert.equal(snap.counters.pay_notify_failed_total, 1)
  assert.equal(typeof snap.startedAt, 'string')
})

test('耗时统计给出次数、平均值与最大值', () => {
  metrics.reset()
  metrics.observe('http_request_ms', 10)
  metrics.observe('http_request_ms', 30)
  const view = metrics.snapshot().timings.http_request_ms
  assert.equal(view.count, 2)
  assert.equal(view.avgMs, 20)
  assert.equal(view.maxMs, 30)
})

test('非法数值被忽略，reset 清空', () => {
  metrics.reset()
  metrics.observe('x', NaN)
  metrics.inc('', 5)
  assert.deepEqual(metrics.snapshot().counters, {})
  assert.deepEqual(metrics.snapshot().timings, {})
  metrics.inc('a')
  metrics.reset()
  assert.deepEqual(metrics.snapshot().counters, {})
})
