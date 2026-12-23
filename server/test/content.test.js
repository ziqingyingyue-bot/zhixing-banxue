/**
 * 红色卡片内容注入单测：只读快照、资料注入范围、深度解读不越界。
 * 运行：node test/content.test.js
 */
const assert = require('node:assert')
const cards = require('../src/content/cards')

let passed = 0
function it(name, fn) {
  fn()
  passed += 1
  console.log('  ✓ ' + name)
}

console.log('content')

it('快照包含 20 张卡片与 6 个主题', () => {
  assert.strictEqual(cards.cards.length, 20)
  assert.strictEqual(cards.topics.length, 6)
})

it('按 id 取卡片，未知 id 返回 null', () => {
  const card = cards.getCard('rc_01')
  assert.ok(card)
  assert.ok(card.title)
  assert.strictEqual(cards.getCard('rc_999'), null)
  assert.strictEqual(cards.getCard(undefined), null)
})

it('普通问答资料包含来源，但不含深度分析角度', () => {
  const card = cards.getCard('rc_01')
  const ctx = cards.buildContext(card)
  assert.ok(ctx.includes('来源：'))
  assert.ok(ctx.includes(card.title))
  assert.ok(!ctx.includes('可展开的分析角度'))
})

it('深度解读在普通资料基础上追加分析角度', () => {
  const card = cards.getCard('rc_01')
  const deep = cards.buildContext(card, { deep: true })
  assert.ok(deep.includes('可展开的分析角度'))
  assert.ok(deep.length >= cards.buildContext(card).length)
})

it('资料长度有上限，避免撑爆上下文', () => {
  const card = cards.getCard('rc_01')
  assert.ok(cards.buildContext(card, { deep: true }).length <= 3000)
  assert.strictEqual(cards.buildContext(null), '')
})

console.log(`content: ${passed} passed`)
