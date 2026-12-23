const test = require('node:test')
const assert = require('node:assert/strict')
const { resolveAccess, FEATURES, periodKey } = require('../src/lib/features')

test('免费用户 AI 问答为 20 次/天；会员不按次，走共用 token 池', () => {
  const free = resolveAccess('ai_chat', { vipActive: false, usage: { free: 5 } })
  assert.equal(free.allowed, true)
  assert.equal(free.source, 'free')
  assert.equal(free.limit, 20)
  assert.equal(free.remaining, 15)
  assert.equal(free.unit, 'count')

  // 会员：池里有余量就放行，单位是 token，不设次数上限
  const vip = resolveAccess('ai_chat', { vipActive: true, tokenRemaining: 150000 })
  assert.equal(vip.source, 'vip')
  assert.equal(vip.allowed, true)
  assert.equal(vip.limit, null)
  assert.equal(vip.unit, 'token')

  // 会员：池耗尽且没有次数包 → 拒绝
  const drained = resolveAccess('ai_chat', { vipActive: true, tokenRemaining: 0 })
  assert.equal(drained.allowed, false)
  assert.equal(drained.unit, 'token')
})

test('会员 token 池每日 21 万，按实际消耗递减', () => {
  const pool = FEATURES.ai_tokens
  assert.equal(pool.vip.limit, 210000)
  assert.equal(pool.vip.period, 'day')
  assert.equal(pool.vip.unit, 'token')

  const used = resolveAccess('ai_tokens', { vipActive: true, usage: { vip: 90000 } })
  assert.equal(used.allowed, true)
  assert.equal(used.limit, 210000)
  assert.equal(used.used, 90000)
  assert.equal(used.remaining, 120000)

  const out = resolveAccess('ai_tokens', { vipActive: true, usage: { vip: 210001 } })
  assert.equal(out.allowed, false)
  assert.equal(out.remaining, 0, '用超了也不能出现负数')
})

test('免费用户拍照录题每日 5 次，会员走池', () => {
  assert.equal(FEATURES.image_quota.free.limit, 5)
  assert.equal(FEATURES.image_quota.free.period, 'day')

  const free = resolveAccess('image_quota', { vipActive: false, usage: { free: 2 } })
  assert.equal(free.allowed, true)
  assert.equal(free.remaining, 3)

  const exhausted = resolveAccess('image_quota', { vipActive: false, usage: { free: 5 } })
  assert.equal(exhausted.allowed, false)

  const vip = resolveAccess('image_quota', { vipActive: true, tokenRemaining: 1000 })
  assert.equal(vip.allowed, true)
  assert.equal(vip.source, 'vip')
  assert.equal(vip.unit, 'token')
})

test('会员池耗尽后可用次数包兜底', () => {
  const withPack = resolveAccess('ai_chat', { vipActive: true, tokenRemaining: 0, packRemaining: 30 })
  assert.equal(withPack.allowed, true)
  assert.equal(withPack.source, 'pack')
  assert.equal(withPack.remaining, 30)
  assert.equal(withPack.unit, 'count')
})

test('免费额度用尽后由次数包兜底', () => {
  const exhausted = resolveAccess('ai_chat', { vipActive: false, usage: { free: 20 } })
  assert.equal(exhausted.allowed, false)

  const withPack = resolveAccess('ai_chat', { vipActive: false, usage: { free: 20 }, packRemaining: 3 })
  assert.equal(withPack.allowed, true)
  assert.equal(withPack.source, 'pack')
  assert.equal(withPack.remaining, 3)
})

test('会员专属项对免费用户关闭，会员可用', () => {
  assert.equal(resolveAccess('red_topics', { vipActive: false }).allowed, false)
  assert.equal(resolveAccess('red_topics', { vipActive: true }).allowed, true)
  assert.equal(resolveAccess('red_archive_all', { vipActive: false }).allowed, false)
})

test('云同步要求正式账号，会员但未绑定手机号也不放行', () => {
  const guestVip = resolveAccess('cloud_sync', { vipActive: true, formal: false })
  assert.equal(guestVip.allowed, false)
  const formalVip = resolveAccess('cloud_sync', { vipActive: true, formal: true })
  assert.equal(formalVip.allowed, true)
})

test('试用与预览标记原样透出，便于客户端提示增值', () => {
  const trial = resolveAccess('mistake_deep', { vipActive: false, usage: { free: 0 } })
  assert.equal(trial.allowed, true)
  assert.equal(trial.trial, true)

  const preview = resolveAccess('study_report', { vipActive: false, usage: { free: 0 } })
  assert.equal(preview.allowed, true)
  assert.equal(preview.preview, true)
})

test('额度周期按 UTC+8 切分，周一为起点', () => {
  assert.equal(periodKey('day', new Date('2026-10-20T15:59:59Z')), '2026-10-20')
  assert.equal(periodKey('day', new Date('2026-10-20T16:00:00Z')), '2026-10-21')
  // 2026-10-20 是周二，本周一为 10-19
  assert.equal(periodKey('week', new Date('2026-10-20T02:00:00Z')), 'W2026-10-19')
  assert.equal(periodKey('month', new Date('2026-10-31T16:00:00Z')), '2026-11')
})

test('每个 feature 都有合法额度规则且包与商品一一对应', () => {
  const periods = new Set(['day', 'week', 'month'])
  for (const [key, rule] of Object.entries(FEATURES)) {
    assert.ok(rule.label, `${key} 缺少 label`)
    for (const side of ['free', 'vip']) {
      if (rule[side] && typeof rule[side] === 'object') {
        assert.ok(Number.isInteger(rule[side].limit) && rule[side].limit > 0, `${key}.${side} 额度不合法`)
        assert.ok(periods.has(rule[side].period), `${key}.${side} 周期不合法`)
      }
    }
  }
  assert.equal(FEATURES.ai_chat.pack, 'ai_chat')
  assert.equal(FEATURES.mistake_deep.pack, 'mistake_deep')
})
