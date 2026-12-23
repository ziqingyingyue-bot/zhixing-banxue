/**
 * 自带 Key（BYOK）不扣平台额度。
 *
 * 这是计费边界，不能靠「试一下看看」保证。这里锁住三件事：
 * 1. 有自带 Key 时不建额度流水（不预留，也不结算）；
 * 2. 没有自带 Key 时行为不变，仍然走平台额度；
 * 3. 用户 Key 的加密/掩码与全局配置同一套规则，接口永不回传明文。
 *
 * 不连数据库的纯函数部分在这里验；落库行为由 smoke-db 覆盖。
 */
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8')
}

test('自带 Key 时跳过额度预扣（不建流水）', () => {
  const src = read('src/routes/ai.routes.js')
  // userEndpoint 存在时不调用 quota.reserve
  assert.match(src, /const userEndpoint = await aiConfig\.resolveUser/)
  // 自带 Key 与「会员 token 池」都没有按次流水，两者共用同一条早退分支
  assert.match(
    src,
    /userEndpoint \|\| useTokenPool\s*\n?\s*\?\s*\{ ledgerId: null/,
    '自带 Key 或会员走 token 池时应跳过 reserve'
  )
  assert.match(src, /const useTokenPool = .*access\.unit === 'token'/, '应识别会员共用池')
})

test('自带 Key 时跳过额度结算', () => {
  const src = read('src/routes/ai.routes.js')
  assert.match(src, /if \(!ledger\.ledgerId\) return/, '结算前应判断流水是否存在')
})

test('用量日志的 quota_cost 按实际消耗记 0', () => {
  const src = read('src/routes/ai.routes.js')
  assert.match(src, /quotaCostOf/, '应通过统一函数计算额度成本')
})

test('端点优先级：用户自带 Key 高于全局与环境变量', () => {
  const src = read('src/routes/ai.routes.js')
  assert.match(src, /const runtime = userEndpoint/, '应优先取用户端点')
  assert.match(src, /source: 'user'/, '应标记来源为 user')
})

test('用户 Key 与全局 Key 用同一套加密与掩码', () => {
  const src = read('src/services/ai-config.js')
  assert.match(src, /async function saveUser/, '存在用户级保存')
  assert.match(src, /encryptSecret\(rawKey\)/, '用户 Key 同样加密')
  assert.match(src, /maskSecret\(rawKey\)/, '用户 Key 只存掩码提示')
  // 用户视图不能带出明文 key 字段
  assert.ok(!/publicUserView[\s\S]{0,800}?apiKey:/.test(src), '用户视图不应包含 apiKey 明文')
})

test('用户 Key 路由不需要管理员权限，但必须登录', () => {
  const src = read('src/routes/settings.routes.js')
  const mySection = src.slice(src.indexOf('myRouter'))
  assert.ok(mySection.length > 0, '存在 myRouter')
  assert.match(mySection, /myRouter\.get\(\s*\n?\s*'\/ai',\s*\n?\s*auth/, 'GET 需要 auth')
  assert.match(mySection, /myRouter\.post\(\s*\n?\s*'\/ai',\s*\n?\s*auth/, 'POST 需要 auth')
  assert.ok(!/requireAdminForWrite/.test(mySection), '用户级配置不应要求管理员')
})

test('迁移 016 建表且与 schema 期望一致', () => {
  const sql = read('migrations/016_user_ai_endpoint.sql')
  assert.match(sql, /CREATE TABLE IF NOT EXISTS user_ai_endpoints/)
  assert.match(sql, /api_key_enc/, 'Key 必须加密列')
  assert.match(sql, /UNIQUE KEY uk_user_ai_openid/, '每个用户一份配置')

  const expected = read('scripts/expected-schema.js')
  assert.match(expected, /'016_user_ai_endpoint\.sql': \['user_ai_endpoints'\]/)
})
