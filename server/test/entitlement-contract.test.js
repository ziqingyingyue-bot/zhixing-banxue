/**
 * 会员判定与额度读取的字段契约。
 *
 * 背景：服务端 /api/me/entitlements 返回 { vip: { active, validTo, kind }, items }，
 * 有效期在 vip.validTo 里。前端早期读顶层 overview.vipValidTo，永远 undefined，
 * 导致 isVip() 恒为 false、「我的」页永远显示「免费版」、会员页有效期也不显示。
 *
 * 这类 bug 不抛错、不打日志，只表现为「会员状态不对」，必须靠测试守住。
 */
const test = require('node:test')
const assert = require('node:assert')
const path = require('path')

const MP = path.join(__dirname, '..', '..', 'miniprogram')

// entitlement.js 只依赖 api/auth，加载时不会真的发请求
const entitlement = require(path.join(MP, 'services', 'entitlement.js'))

const FUTURE = '2099-01-01T00:00:00.000Z'
const PAST = '2020-01-01T00:00:00.000Z'

test('服务端真实结构：vip.validTo 在未来 → 是会员', () => {
  const overview = { vip: { active: true, validTo: FUTURE, kind: 'monthly' }, items: [] }
  assert.equal(entitlement.isVip(overview), true)
})

test('服务端真实结构：vip.validTo 为 null → 非会员', () => {
  const overview = { vip: { active: false, validTo: null, kind: null }, items: [] }
  assert.equal(entitlement.isVip(overview), false)
})

test('已过期 → 非会员', () => {
  const overview = { vip: { active: true, validTo: PAST, kind: 'monthly' }, items: [] }
  assert.equal(entitlement.isVip(overview), false)
})

test('兼容旧结构（顶层 vipValidTo）', () => {
  assert.equal(entitlement.isVip({ vipValidTo: FUTURE }), true)
})

test('空值与异常输入不抛错', () => {
  assert.equal(entitlement.isVip(null), false)
  assert.equal(entitlement.isVip({}), false)
  assert.equal(entitlement.isVip({ vip: {} }), false)
  assert.equal(entitlement.isVip({ vip: { validTo: 'not-a-date' } }), false)
})

test('vipValidTo() 优先返回 vip.validTo', () => {
  const overview = { vip: { validTo: FUTURE }, vipValidTo: PAST }
  assert.equal(entitlement.vipValidTo(overview), FUTURE)
})

test('aiQuota 从 items 里取 ai_chat', () => {
  const overview = {
    items: [
      { feature: 'ai_chat', label: 'AI 问答', remaining: 20, limit: 20, used: 0, period: 'day' },
      { feature: 'book_guide', remaining: 3, limit: 3 }
    ]
  }
  const quota = entitlement.aiQuota(overview)
  assert.ok(quota, '应能取到额度')
  assert.equal(quota.remaining, 20)
  assert.equal(quota.limit, 20)
})

test('aiQuota 缺少 ai_chat 时返回 null（页面据此显示读取失败）', () => {
  assert.equal(entitlement.aiQuota({ items: [] }), null)
  assert.equal(entitlement.aiQuota(null), null)
})

test('页面不再直接读 overview.vipValidTo', () => {
  const fs = require('fs')
  const files = [
    path.join(MP, 'pages', 'mine', 'index.js'),
    path.join(MP, 'subpkg-mine', 'pages', 'membership', 'membership.js')
  ]
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8')
    // 允许注释里出现，但不允许实际读取该字段
    const bad = src
      .split(/\r?\n/)
      .filter((line) => /overview\.vipValidTo/.test(line) && !/^\s*(\/\/|\*)/.test(line))
    assert.deepEqual(bad, [], `${path.basename(file)} 仍在读 overview.vipValidTo：${bad.join(' | ')}`)
  }
})
