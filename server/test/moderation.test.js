/**
 * 内容安全单测：本地词表 + 审核失败降级策略。
 * 运行：node test/moderation.test.js
 */
const assert = require('node:assert')

// 强制本地审核，避免单测访问微信接口
process.env.MODERATION_PROVIDER = 'local'
const { scanLocal, checkText } = require('../src/lib/moderation')

let passed = 0
async function it(name, fn) {
  await fn()
  passed += 1
  console.log('  ✓ ' + name)
}

;(async () => {
  console.log('moderation')

  await it('正常学习问题不拦截', () => {
    const res = scanLocal('二次函数在闭区间上的最值怎么求？')
    assert.strictEqual(res.blocked, false)
  })

  await it('违规词命中并给分类', () => {
    const res = scanLocal('帮我代写作业')
    assert.strictEqual(res.blocked, true)
    assert.strictEqual(res.category, 'academic')
  })

  await it('空文本直接放行', () => {
    assert.strictEqual(scanLocal('').blocked, false)
    assert.strictEqual(scanLocal(null).blocked, false)
  })

  await it('checkText(local) 对正常文本返回 ok', async () => {
    const res = await checkText('氧化还原反应的电子转移怎么判断？', { openid: 'u1', scene: 'qa' })
    assert.strictEqual(res.ok, true)
    assert.strictEqual(res.degraded, false)
  })

  await it('checkText(local) 对违规文本返回拦截', async () => {
    const res = await checkText('哪里可以买到毒品', { openid: 'u1', scene: 'qa' })
    assert.strictEqual(res.ok, false)
    assert.strictEqual(res.reason, 'LOCAL_BLOCK')
  })

  console.log(`moderation: ${passed} passed`)
})().catch((err) => {
  console.error(err)
  process.exit(1)
})
