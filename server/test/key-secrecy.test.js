/**
 * 「客户能用但看不到 Key」的回归锁。
 *
 * 这条承诺有多个实现面，任何一处改动都可能破坏它：
 * - 上游错误文本必须脱敏（401 报错体常回显 Key）；
 * - 响应体只能出现掩码；
 * - 小程序包里不能有 Key；
 * - 存储必须是密文。
 *
 * 这里逐项锁住，改动时先失败，避免悄悄泄漏。
 */
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const { sanitizeUpstreamText } = require('../src/adapter/dsh')

const KEY = 'sk-proj-ABCDEFGHIJKLMNOPQRSTUV12345678'

test('上游完整回显 Key 时被替换掉', () => {
  const out = sanitizeUpstreamText(`Incorrect API key provided: ${KEY}`, KEY)
  assert.ok(!out.includes('ABCDEFGHIJKLMNOPQRSTUV'), '不得包含 Key 主体')
  assert.match(out, /sk-\*\*\*\*/)
})

test('上游只回显 Key 首尾时也被遮掉', () => {
  const out = sanitizeUpstreamText('Your api key: sk-proj-ABCDEFG****5678 is invalid', KEY)
  assert.ok(!out.includes('ABCDEFG'), '不得包含 Key 前缀')
})

test('裸 token（不带 sk- 前缀）同样被遮', () => {
  const raw = 'token 9f8e7d6c5b4a39281706f5e4d3c2b1a0 rejected'
  const out = sanitizeUpstreamText(raw, KEY)
  assert.ok(!out.includes('9f8e7d6c5b4a39281706f5e4d3c2b1a0'))
})

test('普通错误文案不被误伤', () => {
  const msg = 'Request too large for model deepseek-chat'
  assert.equal(sanitizeUpstreamText(msg, KEY), msg)
})

test('空值不抛错', () => {
  assert.equal(sanitizeUpstreamText('', KEY), '')
  assert.equal(sanitizeUpstreamText(null, KEY), '')
})

test('流式适配器把 detail 脱敏后才带出', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/adapter/dsh.js'), 'utf8')
  // 不应出现「未脱敏的 detail 直接回传」
  assert.ok(!/detail:\s*detail\.slice/.test(src), 'detail 必须先经 sanitizeUpstreamText')
  assert.match(src, /sanitizeUpstreamText\(detail, apiKey\)/)
})

test('探针同样走统一脱敏', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/adapter/dsh.js'), 'utf8')
  assert.match(src, /sanitizeUpstreamText\(text, apiKey\)/)
})

test('AI 设置接口只返回掩码', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/routes/settings.routes.js'), 'utf8')
  for (const line of src.split(/\r?\n/)) {
    if (!/res\.json/.test(line)) continue
    if (/apiKey\s*:/.test(line)) {
      assert.match(line, /maskSecret|hint/, '响应体出现 apiKey 时必须已脱敏')
    }
  }
})

test('用户 Key 以密文落库，只存掩码提示', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'migrations/016_user_ai_endpoint.sql'), 'utf8')
  assert.match(sql, /api_key_enc\s+VARBINARY/, 'Key 列必须是二进制密文')
  assert.match(sql, /api_key_hint/, '只存掩码提示')
  assert.ok(!/api_key\s+VARCHAR\(\d+\)\s+NOT NULL COMMENT '(?!.*密文)/.test(sql), '不应存在明文 Key 列')
})

test('小程序源码不含 Key', () => {
  const mp = path.join(ROOT, '..', 'miniprogram')
  const offenders = []
  function walk(dir) {
    if (!fs.existsSync(dir)) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (/\.(js|json|wxml)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8')
        if (/sk-[A-Za-z0-9_-]{16,}/.test(text)) offenders.push(entry.name)
      }
    }
  }
  walk(mp)
  assert.deepEqual(offenders, [], `小程序包内不应有 Key：${offenders.join(', ')}`)
})
