/**
 * 错题解析的标签识别容错。
 *
 * 背景：模型实际输出常用「」书名号写段落标题（「错因」、「参考答案」），
 * 而解析器早期只认 ： 与 ** 与 【】，一旦对不上就 returned generated=false，
 * 前端只能回落到三步自检 —— 这个失败非常隐蔽：接口 200、界面有内容，但内容不是 AI 的。
 *
 * 这里锁住四种括号形态，以及「段落不吞下一段」的切片正确性。
 */
const test = require('node:test')
const assert = require('node:assert')

const { parseAnalysis } = require('../src/routes/mistakes.routes')

const SECTIONS = ['cause', 'keyStep', 'knowledge', 'prerequisite', 'answer']

function assertNoBleed(result) {
  const labelWords = /错因|关键一步|知识溯源|前置知识|参考答案/
  for (const key of SECTIONS) {
    const value = result[key] || ''
    assert.ok(!labelWords.test(value), `${key} 不应包含其他段落的标题，实际：${JSON.stringify(value.slice(0, 60))}`)
  }
}

test('书名号「」格式能解析全部五段', () => {
  const text = [
    '「错因」：概念不清。',
    '「关键一步」：先求对称轴。',
    '「知识溯源」：数学 · 二次函数最值',
    '「前置知识」：配方法。',
    '「参考答案」：最大值 3，最小值 -1。'
  ].join('\n')
  const out = parseAnalysis(text)
  assert.match(out.cause, /概念不清/)
  assert.match(out.keyStep, /对称轴/)
  assert.match(out.knowledge, /二次函数/)
  assert.match(out.prerequisite, /配方法/)
  assert.match(out.answer, /最大值 3/)
  assertNoBleed(out)
})

test('方括号【】格式保持可用', () => {
  const text = ['【错因】审题偏差', '【关键一步】看区间', '【参考答案】答：3 和 -1'].join('\n')
  const out = parseAnalysis(text)
  assert.match(out.cause, /审题偏差/)
  assert.match(out.answer, /3 和 -1/)
  assertNoBleed(out)
})

test('Markdown 加粗格式保持可用', () => {
  const text = ['**错因**：计算失误', '**关键一步**：先配方', '**参考答案**：x=2'].join('\n')
  const out = parseAnalysis(text)
  assert.match(out.cause, /计算失误/)
  assert.match(out.answer, /x=2/)
  assertNoBleed(out)
})

test('参考答案段单独成段，不被前置知识吞掉', () => {
  const text = ['「前置知识」：配方法。', '「参考答案」：f(2)=-1，是本题最小值。'].join('\n')
  const out = parseAnalysis(text)
  assert.match(out.prerequisite, /配方法/)
  assert.match(out.answer, /最小值/)
  assert.ok(!out.prerequisite.includes('参考答案'))
})

test('多行参考答案内容完整保留', () => {
  const text = [
    '「错因」：概念不清。',
    '「参考答案」：配方得 (x-2)²-1。',
    '因为 2∈[0,3]，最小值 f(2)=-1。',
    '端点 f(0)=3，f(3)=0，最大值 3。'
  ].join('\n')
  const out = parseAnalysis(text)
  assert.match(out.answer, /f\(2\)=-1/)
  assert.match(out.answer, /最大值 3/)
})

test('完全不合格式时不伪造段落', () => {
  const out = parseAnalysis('这道题我建议你问老师。')
  for (const key of SECTIONS) {
    // 未出现的段落是空串或 undefined，都表示「没解析到」，不能有内容
    assert.ok(!out[key], `${key} 应为空，实际：${JSON.stringify(out[key])}`)
  }
})
