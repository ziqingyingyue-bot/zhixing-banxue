/**
 * AI 端点配置的安全契约：
 * 加密可逆、掩码不泄露、URL/路径校验拦住明显错误。
 * 这些是不连数据库就能验的部分；落库行为由 smoke-db 覆盖。
 */
const test = require('node:test')
const assert = require('node:assert')

const aiConfig = require('../src/services/ai-config')

test('加密后能解回原文', () => {
  const key = 'sk-abcdefghijklmnopqrstuvwxyz123456'
  const blob = aiConfig.encryptSecret(key)
  assert.ok(Buffer.isBuffer(blob))
  assert.notEqual(blob.toString('utf8'), key, '密文不应包含明文')
  assert.equal(aiConfig.decryptSecret(blob), key)
})

test('同一明文两次加密结果不同（随机 IV）', () => {
  const a = aiConfig.encryptSecret('sk-test-key-12345678')
  const b = aiConfig.encryptSecret('sk-test-key-12345678')
  assert.notEqual(a.toString('base64'), b.toString('base64'))
  assert.equal(aiConfig.decryptSecret(a), aiConfig.decryptSecret(b))
})

test('密文被篡改时解密返回空串而不是抛错', () => {
  const blob = aiConfig.encryptSecret('sk-should-not-survive')
  blob[blob.length - 1] ^= 0xff
  assert.equal(aiConfig.decryptSecret(blob), '')
})

test('空值与过短密文安全返回空串', () => {
  assert.equal(aiConfig.decryptSecret(null), '')
  assert.equal(aiConfig.decryptSecret(Buffer.alloc(4)), '')
})

test('掩码只留前 3 后 4，短 Key 全遮', () => {
  assert.equal(aiConfig.maskSecret('sk-1234567890abcdef'), 'sk-****cdef')
  assert.equal(aiConfig.maskSecret('short'), '****')
  assert.equal(aiConfig.maskSecret(''), '')
  // 掩码本身不能让人反推出中间的字符
  assert.ok(!aiConfig.maskSecret('sk-1234567890abcdef').includes('4567890'))
})

test('接口地址只接受 http/https，并去掉尾部斜杠', () => {
  assert.equal(aiConfig.normalizeBaseUrl('https://api.deepseek.com/'), 'https://api.deepseek.com')
  assert.equal(aiConfig.normalizeBaseUrl('http://127.0.0.1:8000/v1'), 'http://127.0.0.1:8000/v1')
  assert.equal(aiConfig.normalizeBaseUrl(''), '')
  assert.throws(() => aiConfig.normalizeBaseUrl('ftp://example.com'), /http\/https/)
  assert.throws(() => aiConfig.normalizeBaseUrl('not-a-url'), /格式不正确/)
})

test('补全路径统一补前导斜杠并带默认值', () => {
  assert.equal(aiConfig.normalizePath(''), '/v1/chat/completions')
  assert.equal(aiConfig.normalizePath('v1/chat/completions'), '/v1/chat/completions')
  assert.equal(aiConfig.normalizePath('/chat/completions'), '/chat/completions')
})
