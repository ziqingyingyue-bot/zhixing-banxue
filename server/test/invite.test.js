const test = require('node:test')
const assert = require('node:assert/strict')
const { newInviteCode, normalizeCode, maskOpenid, CODE_RE } = require('../src/lib/invite')

test('邀请码为 6 位、只含去混字符', () => {
  for (let i = 0; i < 50; i += 1) {
    const code = newInviteCode()
    assert.equal(code.length, 6)
    assert.match(code, CODE_RE)
    assert.equal(/[0O1I]/.test(code), false)
  }
})

test('输入归一化：去空格、转大写', () => {
  assert.equal(normalizeCode(' ab2 cd3 '), 'AB2CD3')
  assert.equal(normalizeCode('ab2cd3'), 'AB2CD3')
})

test('非法邀请码归一化为空串', () => {
  assert.equal(normalizeCode(''), '')
  assert.equal(normalizeCode('ABC'), '')
  assert.equal(normalizeCode('AB0CD3'), '')
  assert.equal(normalizeCode(null), '')
})

test('openid 脱敏只保留首尾', () => {
  assert.equal(maskOpenid('oABCDEFG1234567890'), 'oABC***90')
  assert.equal(maskOpenid('abc'), 'ab***')
  assert.equal(maskOpenid(''), '')
})

test('两次生成不同码（概率性，允许偶发相同但不应连续大量重复）', () => {
  const set = new Set()
  for (let i = 0; i < 20; i += 1) set.add(newInviteCode())
  assert.ok(set.size > 15, `20 次生成只有 ${set.size} 个不同码`)
})
