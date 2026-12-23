const test = require('node:test')
const assert = require('node:assert/strict')
const { resolveAccess, FEATURES } = require('../src/lib/features')

const quotaFeatures = Object.entries(FEATURES).filter(([, rule]) => rule.free && typeof rule.free === 'object')

test('所有带额度项：用尽即不可用（无包）', () => {
  for (const [key, rule] of quotaFeatures) {
    const limit = rule.free.limit
    const access = resolveAccess(key, { vipActive: false, usage: { free: limit }, packRemaining: 0 })
    assert.equal(access.allowed, false, `${key} 用尽后仍放行`)
    assert.equal(access.remaining, 0)
  }
})

test('会员额度优先于免费额度（即使免费已用尽）', () => {
  for (const [key, rule] of quotaFeatures) {
    if (!rule.vip || typeof rule.vip !== 'object') continue
    const access = resolveAccess(key, { vipActive: true, usage: { free: rule.free.limit, vip: 0 } })
    assert.equal(access.allowed, true, `${key} 会员应可用`)
    assert.equal(access.source, 'vip')
    assert.equal(access.limit, rule.vip.limit)
  }
})

test('配额耗尽且无包时返回 none，不静默放行', () => {
  const access = resolveAccess('mistake_practice', { vipActive: false, usage: { free: 3 }, packRemaining: 0 })
  assert.equal(access.allowed, false)
  assert.equal(access.source, 'none')
})

test('不限次权益不受 usage 影响', () => {
  const access = resolveAccess('red_today', { vipActive: false, usage: { free: 99999 } })
  assert.equal(access.allowed, true)
  assert.equal(access.limit, null)
})
