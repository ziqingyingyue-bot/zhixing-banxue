/**
 * SSE 解析单测：跨 chunk 半行、CRLF、注释帧、[DONE]。
 * 运行：node test/sse.test.js
 */
const assert = require('node:assert')
const { createSseParser } = require('../src/adapter/dsh')

let passed = 0
function it(name, fn) {
  fn()
  passed += 1
  console.log('  ✓ ' + name)
}

function collect() {
  const events = []
  const push = createSseParser((e) => events.push(e))
  return { events, push }
}

console.log('sse')

it('单行 data 帧', () => {
  const { events, push } = collect()
  push('data: {"choices":[{"delta":{"content":"你好"}}]}\n')
  assert.strictEqual(events.length, 1)
  assert.ok(events[0].data.includes('你好'))
})

it('一个 chunk 内多帧', () => {
  const { events, push } = collect()
  push('data: {"a":1}\ndata: {"a":2}\n')
  assert.strictEqual(events.length, 2)
})

it('跨 chunk 的半行被拼接', () => {
  const { events, push } = collect()
  push('data: {"choices":[{"del')
  assert.strictEqual(events.length, 0)
  push('ta":{"content":"半行"}}]}\n')
  assert.strictEqual(events.length, 1)
  assert.ok(events[0].data.includes('半行'))
})

it('兼容 CRLF 与注释/空行', () => {
  const { events, push } = collect()
  push(': keep-alive\r\n\r\ndata: {"a":3}\r\n')
  assert.strictEqual(events.length, 1)
  assert.strictEqual(events[0].data, '{"a":3}')
})

it('[DONE] 触发 done 事件', () => {
  const { events, push } = collect()
  push('data: [DONE]\n')
  assert.strictEqual(events.length, 1)
  assert.strictEqual(events[0].done, true)
})

it('非 data 行忽略', () => {
  const { events, push } = collect()
  push('event: message\nid: 1\ndata: {"a":4}\n')
  assert.strictEqual(events.length, 1)
})

console.log(`sse: ${passed} passed`)
