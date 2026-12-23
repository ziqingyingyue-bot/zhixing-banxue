const test = require('node:test')
const assert = require('node:assert/strict')
const { canTransit, assertTransit, TRANSITIONS } = require('../src/lib/order-state')

test('正常支付链路：created→paying→paid→fulfilled', () => {
  assert.equal(canTransit('created', 'paying'), true)
  assert.equal(canTransit('paying', 'paid'), true)
  assert.equal(canTransit('paid', 'fulfilled'), true)
})

test('回调先于预支付时允许 created→paid（避免掉单）', () => {
  assert.equal(canTransit('created', 'paid'), true)
})

test('退款链路：paid→refunding→refunded', () => {
  assert.equal(canTransit('paid', 'refunding'), true)
  assert.equal(canTransit('fulfilled', 'refunding'), true)
  assert.equal(canTransit('refunding', 'refunded'), true)
})

test('终态不可回退', () => {
  for (const terminal of ['refunded', 'closed']) {
    assert.deepEqual(TRANSITIONS[terminal], [])
    assert.equal(canTransit(terminal, 'paid'), false)
    assert.equal(canTransit(terminal, 'refunding'), false)
  }
})

test('非法迁移抛出 ORDER_STATE_CONFLICT', () => {
  assert.throws(
    () => assertTransit('created', 'refunded'),
    (err) => err.code === 'ORDER_STATE_CONFLICT'
  )
  assert.throws(() => assertTransit('closed', 'paid'))
})
