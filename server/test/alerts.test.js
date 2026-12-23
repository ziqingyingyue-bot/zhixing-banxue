const test = require('node:test')
const assert = require('node:assert/strict')
const alerts = require('../src/lib/alerts')

test('首次告警写历史并调用 sink', async () => {
  alerts.reset()
  alerts.setMinInterval(0)
  const seen = []
  alerts.setSink(async (entry) => seen.push(entry))
  const result = await alerts.raise('ai_circuit_open', 'AI 熔断', { retryAfterMs: 1000 })
  assert.equal(result.suppressed, false)
  assert.equal(seen.length, 1)
  assert.equal(seen[0].key, 'ai_circuit_open')
  assert.equal(seen[0].detail.retryAfterMs, 1000)
  assert.equal(alerts.recent(10).length, 1)
})

test('同 key 在最小间隔内被抑制，不同 key 不受影响', async () => {
  alerts.reset()
  alerts.setMinInterval(60000)
  const seen = []
  alerts.setSink(async (entry) => seen.push(entry))
  assert.equal((await alerts.raise('pay_notify_failed', '支付回调失败')).suppressed, false)
  assert.equal((await alerts.raise('pay_notify_failed', '支付回调失败')).suppressed, true)
  assert.equal((await alerts.raise('db_down', '数据库不可用')).suppressed, false)
  assert.equal(seen.length, 2)
})

test('recent 只保留最近若干条，reset 清空历史', async () => {
  alerts.reset()
  alerts.setMinInterval(0)
  alerts.setSink(async () => {})
  await alerts.raise('a', '1')
  await alerts.raise('b', '2')
  await alerts.raise('c', '3')
  const recent = alerts.recent(2)
  assert.equal(recent.length, 2)
  assert.equal(recent[0].key, 'b')
  assert.equal(recent[1].key, 'c')
  alerts.reset()
  assert.equal(alerts.recent(10).length, 0)
})
