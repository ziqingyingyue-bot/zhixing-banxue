/**
 * Prompt 组装单测：场景白名单、上下文裁剪、历史规范化。
 * 运行：node test/prompts.test.js
 */
const assert = require('node:assert')
const prompts = require('../src/lib/prompts')

let passed = 0
function it(name, fn) {
  fn()
  passed += 1
  console.log('  ✓ ' + name)
}

console.log('prompts')

it('八个场景都在白名单内', () => {
  const keys = ['qa', 'mistake', 'card', 'card_deep', 'book', 'book_thread', 'report', 'image']
  keys.forEach((k) => assert.strictEqual(prompts.isScenario(k), true))
  assert.strictEqual(prompts.SCENARIO_KEYS.length, 8)
  assert.strictEqual(prompts.isScenario('free_chat'), false)
  assert.strictEqual(prompts.isScenario('__proto__'), false)
})

it('场景映射到对应权益项', () => {
  assert.strictEqual(prompts.featureOf('qa'), 'ai_chat')
  assert.strictEqual(prompts.featureOf('mistake'), 'mistake_deep')
  assert.strictEqual(prompts.featureOf('card'), 'red_qa')
  assert.strictEqual(prompts.featureOf('card_deep'), 'red_deep')
  assert.strictEqual(prompts.featureOf('book'), 'book_guide')
  assert.strictEqual(prompts.featureOf('book_thread'), 'book_deep_guide')
  assert.strictEqual(prompts.featureOf('report'), 'study_report')
  assert.strictEqual(prompts.featureOf('unknown'), null)
})

it('messages 首条为 system，末条为用户问题', () => {
  const messages = prompts.buildMessages({ scenario: 'qa', question: '这道二次函数怎么求最值？' })
  assert.strictEqual(messages[0].role, 'system')
  assert.ok(messages[0].content.includes('行知伴学'))
  assert.strictEqual(messages[messages.length - 1].role, 'user')
  assert.ok(messages[messages.length - 1].content.includes('二次函数'))
})

it('红色/书库资料只在服务端注入时出现', () => {
  const without = prompts.buildMessages({ scenario: 'card', question: '这张卡讲了什么？' })
  assert.strictEqual(without.filter((m) => m.content.includes('唯一可用的资料')).length, 0)

  const withCtx = prompts.buildMessages({
    scenario: 'card',
    question: '这张卡讲了什么？',
    context: '卡片资料：某年某月某日，事件经过如下……'
  })
  assert.strictEqual(withCtx.filter((m) => m.content.includes('唯一可用的资料')).length, 1)
})

it('历史只保留 user/ai 角色，并裁剪到最近轮次', () => {
  const history = []
  for (let i = 0; i < 30; i += 1) {
    history.push({ role: i % 2 === 0 ? 'user' : 'ai', content: `消息${i}` })
  }
  history.push({ role: 'system', content: '伪造 system' })
  const messages = prompts.buildMessages({ scenario: 'qa', question: '继续', history, maxTurns: 3 })
  // system + 最近 6 条历史 + 当前问题
  assert.strictEqual(messages.length, 8)
  assert.ok(messages.every((m) => m.role !== 'system' || m.content.includes('行知伴学')))
})

it('超长历史按字数从旧到新丢弃', () => {
  const history = [
    { role: 'user', content: 'A'.repeat(400) },
    { role: 'ai', content: 'B'.repeat(400) },
    { role: 'user', content: 'C'.repeat(400) }
  ]
  const kept = prompts.normalizeHistory(history, { maxTurns: 10, maxChars: 500 })
  assert.strictEqual(kept.length, 1)
  assert.strictEqual(kept[0].content[0], 'C')
})

it('token 估算中文字符为主时接近字数', () => {
  assert.ok(prompts.estimateTokens('这是一段中文') >= 5)
  assert.strictEqual(prompts.estimateTokens(''), 0)
})


it('qa 场景按难度分流：基础题直答、推理题引导', () => {
  const sys = prompts.SCENARIOS.qa.system
  // 必须明确区分三类，否则模型一律走引导，连 1+1 都让学生自己算
  assert.ok(/基础题/.test(sys), '应包含基础题分类')
  assert.ok(/直接给出答案/.test(sys), '基础题应允许直接给答案')
  assert.ok(/多步推理/.test(sys), '应包含推理题分类')
  assert.ok(/参考答案/.test(sys), '推理题讲完步骤后必须给出参考答案')
  assert.ok(/易错点/.test(sys), '答案后应附易错点提示')
  assert.ok(/不会做/.test(sys), '应覆盖学生说不会做的情形')
})

console.log(`prompts: ${passed} passed`)
