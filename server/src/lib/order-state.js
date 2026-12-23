/**
 * 订单状态机：唯一合法迁移表。
 * 任何更新 status 的地方都必须先过 canTransit，避免回调乱序把订单改回去。
 */
const TRANSITIONS = {
  created: ['paying', 'paid', 'closed'],
  paying: ['paid', 'closed'],
  paid: ['fulfilled', 'refunding'],
  fulfilled: ['refunding'],
  refunding: ['refunded', 'failed'],
  refunded: [],
  closed: [],
  failed: ['refunding']
}

function canTransit(from, to) {
  return (TRANSITIONS[from] || []).includes(to)
}

function assertTransit(from, to) {
  if (!canTransit(from, to)) {
    const err = new Error(`订单状态不允许 ${from} -> ${to}`)
    err.code = 'ORDER_STATE_CONFLICT'
    throw err
  }
}

module.exports = { TRANSITIONS, canTransit, assertTransit }
