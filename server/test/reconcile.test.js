const test = require('node:test')
const assert = require('node:assert/strict')
const { classifyStaleOrders, findPaidWithoutEntitlement, findStaleReservations } = require('../src/lib/reconcile')

const NOW = Date.parse('2026-10-21T12:00:00+08:00')
const minute = 60 * 1000

test('订单按账龄分流：paying 超过 10 分钟查单，超过 2 小时关单', () => {
  const rows = [
    { order_no: 'A', status: 'paying', created_at: new Date(NOW - 15 * minute) },
    { order_no: 'B', status: 'created', created_at: new Date(NOW - 5 * minute) },
    { order_no: 'C', status: 'paying', created_at: new Date(NOW - 3 * 60 * minute) },
    { order_no: 'D', status: 'closed', created_at: new Date(NOW - 5 * 60 * minute) }
  ]
  const result = classifyStaleOrders(rows, NOW)
  assert.deepEqual(result.toQuery, ['A', 'C'])
  assert.deepEqual(result.toClose, ['C'])
})

test('非法创建时间被忽略，空列表安全', () => {
  assert.deepEqual(classifyStaleOrders([{ order_no: 'X', status: 'paying', created_at: 'bad' }], NOW), {
    toQuery: [],
    toClose: []
  })
  assert.deepEqual(classifyStaleOrders(undefined, NOW), { toQuery: [], toClose: [] })
})

test('已支付但没有有效权益的订单会被找出', () => {
  const rows = [
    { order_no: 'A', status: 'paid', entitlement_id: null },
    { order_no: 'B', status: 'fulfilled', entitlement_id: 9 },
    { order_no: 'C', status: 'paid', entitlement_id: null },
    { order_no: 'D', status: 'refunded', entitlement_id: null }
  ]
  assert.deepEqual(findPaidWithoutEntitlement(rows), ['A', 'C'])
  assert.deepEqual(findPaidWithoutEntitlement([]), [])
})

test('长时间 reserved 的额度流水会被找出', () => {
  const rows = [
    { id: 1, feature: 'ai_chat', created_at: new Date(NOW - 30 * minute) },
    { id: 2, feature: 'red_qa', created_at: new Date(NOW - 2 * minute) }
  ]
  assert.deepEqual(findStaleReservations(rows, NOW), [{ id: 1, feature: 'ai_chat' }])
})
