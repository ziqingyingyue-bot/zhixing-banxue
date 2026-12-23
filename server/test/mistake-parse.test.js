/**
 * 错题解析的格式化解析：模型输出 → 四段结构。
 * 这里覆盖真实模型可能的几种写法，避免解析器一改就静默丢段落。
 */
const test = require('node:test')
const assert = require('node:assert')

const { parseAnalysis } = require('../src/routes/mistakes.routes')

test('标准四段（冒号分隔）能完整解析', () => {
  const text = [
    '错因：审题时漏掉了自变量的取值范围。',
    '关键一步：先确认对称轴是否落在闭区间内。',
    '知识溯源：数学 · 二次函数最值；数学 · 定义域。',
    '前置知识：配方法，用来快速找到顶点。'
  ].join('\n')
  const out = parseAnalysis(text)
  assert.match(out.cause, /取值范围/)
  assert.match(out.keyStep, /对称轴/)
  assert.match(out.knowledge, /二次函数最值/)
  assert.match(out.prerequisite, /配方法/)
})

test('Markdown 加粗与【】标记同样识别', () => {
  const text = [
    '**错因**：概念不清。',
    '**【关键一步】**：先画受力分析图。',
    '## 知识溯源：物理 · 牛顿第二定律',
    '前置知识：合力与分力的合成。'
  ].join('\n')
  const out = parseAnalysis(text)
  assert.match(out.cause, /概念不清/)
  assert.match(out.keyStep, /受力分析/)
  assert.match(out.knowledge, /牛顿第二定律/)
  assert.match(out.prerequisite, /合力/)
})

test('段落顺序错乱时仍按标签归位', () => {
  const text = ['知识溯源：数学 · 函数', '错因：计算失误', '前置知识：移项', '关键一步：先配方'].join('\n')
  const out = parseAnalysis(text)
  assert.equal(out.cause, '计算失误')
  assert.equal(out.keyStep, '先配方')
  assert.equal(out.knowledge, '数学 · 函数')
  assert.equal(out.prerequisite, '移项')
})

test('不相干输出不会伪造段落', () => {
  const out = parseAnalysis('这道题我不会，建议你问老师。')
  assert.equal(out.cause, '')
  assert.equal(out.keyStep, '')
  assert.equal(out.knowledge, '')
  assert.equal(out.prerequisite, '')
  // 原文仍保留，便于排查模型到底答了什么
  assert.match(out.raw, /建议你问老师/)
})

test('空输入不抛错', () => {
  const out = parseAnalysis('')
  assert.equal(out.cause, '')
  assert.equal(out.raw, '')
})

test('段落内容不会吞掉下一段', () => {
  const text = ['错因：审题偏差', '关键一步：看区间', '知识溯源：数学 · 定义域', '前置知识：无'].join('\n')
  const out = parseAnalysis(text)
  assert.equal(out.cause, '审题偏差')
  assert.equal(out.keyStep, '看区间')
  assert.ok(!out.cause.includes('关键一步'))
})
