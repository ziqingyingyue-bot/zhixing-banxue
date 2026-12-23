const test = require('node:test')
const assert = require('node:assert/strict')
const { normalizeItem, shouldApply, nextCursor, MAX_PAYLOAD_BYTES } = require('../src/lib/sync')

const NOW = Date.parse('2026-10-21T10:00:00+08:00')

function raw(overrides = {}) {
  return Object.assign(
    { resource: 'mistake', id: 'mk_001', payload: { stem: '二次函数最值' }, updatedAt: NOW - 1000 },
    overrides
  )
}

test('合法记录归一化：payload 保留、时间转 Date', () => {
  const result = normalizeItem(raw(), NOW)
  assert.equal(result.ok, true)
  assert.equal(result.item.resource, 'mistake')
  assert.equal(result.item.id, 'mk_001')
  assert.equal(result.item.deleted, 0)
  assert.deepEqual(result.item.payload, { stem: '二次函数最值' })
  assert.equal(result.item.clientUpdatedAt.getTime(), NOW - 1000)
})

test('非法资源、非法 id、缺失时间被拒绝', () => {
  assert.equal(normalizeItem(raw({ resource: 'orders' }), NOW).reason, 'INVALID_RESOURCE')
  assert.equal(normalizeItem(raw({ id: 'x'.repeat(65) }), NOW).reason, 'INVALID_ID')
  assert.equal(normalizeItem(raw({ updatedAt: 'not-a-date' }), NOW).reason, 'INVALID_TIME')
})

test('删除记录不要求 payload，并置为 null', () => {
  const result = normalizeItem(raw({ deleted: true, payload: undefined }), NOW)
  assert.equal(result.ok, true)
  assert.equal(result.item.deleted, 1)
  assert.equal(result.item.payload, null)
})

test('来自未来的时间与超大 payload 被拒绝', () => {
  assert.equal(normalizeItem(raw({ updatedAt: NOW + 10 * 60 * 1000 }), NOW).reason, 'TIME_IN_FUTURE')
  const big = { text: 'x'.repeat(MAX_PAYLOAD_BYTES + 10) }
  assert.equal(normalizeItem(raw({ payload: big }), NOW).reason, 'PAYLOAD_TOO_LARGE')
})

test('LWW：只有严格更新才覆盖，相同时间保留服务端', () => {
  assert.equal(shouldApply(NOW, NOW - 1), true)
  assert.equal(shouldApply(NOW, NOW), false)
  assert.equal(shouldApply(NOW - 1, NOW), false)
  assert.equal(shouldApply(NOW, null), true)
})

test('拉取游标取最大 serverUpdatedAt，空批次沿用旧游标', () => {
  const rows = [
    { serverUpdatedAt: '2026-10-21T01:00:00.000Z' },
    { serverUpdatedAt: '2026-10-21T02:00:00.000Z' }
  ]
  assert.equal(nextCursor(rows, '2026-10-20T00:00:00.000Z'), '2026-10-21T02:00:00.000Z')
  assert.equal(nextCursor([], '2026-10-20T00:00:00.000Z'), '2026-10-20T00:00:00.000Z')
})
