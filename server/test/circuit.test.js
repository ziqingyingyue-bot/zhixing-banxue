const test = require('node:test')
const assert = require('node:assert/strict')
const { createBreaker } = require('../src/lib/circuit')

function clock(start = 1000) {
  let value = start
  return {
    now: () => value,
    advance: (ms) => {
      value += ms
    }
  }
}

test('closed 状态全部放行，连续失败达到阈值后打开', () => {
  const c = clock()
  const breaker = createBreaker({ threshold: 3, cooldownMs: 1000, now: c.now })
  assert.equal(breaker.allow(), true)
  breaker.failure()
  breaker.failure()
  assert.equal(breaker.snapshot().state, 'closed')
  breaker.failure()
  assert.equal(breaker.snapshot().state, 'open')
  assert.equal(breaker.allow(), false)
})

test('冷却结束后只放一个探测请求，成功则关闭', () => {
  const c = clock()
  const breaker = createBreaker({ threshold: 1, cooldownMs: 1000, now: c.now })
  breaker.failure()
  assert.equal(breaker.allow(), false)
  assert.equal(breaker.snapshot().retryAfterMs, 1000)
  c.advance(1000)
  assert.equal(breaker.allow(), true)
  assert.equal(breaker.snapshot().state, 'half_open')
  // 探测期间不再放行并发请求
  assert.equal(breaker.allow(), false)
  breaker.success()
  assert.equal(breaker.snapshot().state, 'closed')
  assert.equal(breaker.allow(), true)
})

test('半开探测失败立刻重新打开并重新计时', () => {
  const c = clock()
  const breaker = createBreaker({ threshold: 2, cooldownMs: 500, now: c.now })
  breaker.failure()
  breaker.failure()
  c.advance(500)
  assert.equal(breaker.allow(), true)
  breaker.failure()
  assert.equal(breaker.snapshot().state, 'open')
  assert.equal(breaker.snapshot().retryAfterMs, 500)
  assert.equal(breaker.allow(), false)
})

test('探测请求卡住超过冷却期后允许换一个探测，避免永久半开', () => {
  const c = clock()
  const breaker = createBreaker({ threshold: 1, cooldownMs: 500, now: c.now })
  breaker.failure()
  c.advance(500)
  assert.equal(breaker.allow(), true)
  // 不调用 success/failure，模拟请求挂起
  assert.equal(breaker.allow(), false)
  c.advance(500)
  assert.equal(breaker.allow(), true)
})

test('reset 回到 closed 并清空失败计数', () => {
  const breaker = createBreaker({ threshold: 2, cooldownMs: 1000 })
  breaker.failure()
  breaker.failure()
  breaker.reset()
  assert.deepEqual(breaker.snapshot().state, 'closed')
  assert.equal(breaker.snapshot().failures, 0)
})
