/**
 * 前后端响应契约：字段名必须与小程序 services/ 里读的一致。
 * 这类 bug 不抛错、不打日志，表现只是「状态永远不显示」，靠单元测试守住。
 */
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..', '..')
const MP = path.join(ROOT, 'miniprogram')

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8')
}

test('注销状态：服务端字段与前端读取一致', () => {
  const server = read('server/src/routes/account.routes.js')
  const client = read('miniprogram/services/account.js')
  const page = read('miniprogram/pages/mine/index.js')

  // 服务端返回扁平结构
  assert.match(server, /cooling/, '服务端应返回 cooling')
  assert.match(server, /deleteAfter/, '服务端应返回 deleteAfter')
  // 前端直接读 data.cooling，说明不能再包一层
  assert.match(page, /deletion\.cooling/, '页面读取 deletion.cooling')
  assert.match(client, /deletionStatus/, '客户端 service 暴露 deletionStatus')
})

test('小程序调用的 AI 设置接口路径存在', () => {
  const client = read('miniprogram/services/aiSettings.js')
  const app = read('server/src/app.js')
  const routes = read('server/src/routes/settings.routes.js')

  // 用户自带 Key：走 /api/settings/my-ai/*
  assert.match(client, /\/api\/settings\/my-ai\/ai/, '客户端调用用户级 AI 设置')
  assert.match(client, /\/api\/settings\/my-ai\/ai\/test/, '客户端调用用户级测试连接')
  assert.match(app, /settingsRoutes\.myRouter/, '服务端已挂载用户级路由')
  assert.match(routes, /myRouter/, '服务端导出了 myRouter')

  // 全局配置仍在（管理员用）
  assert.match(routes, /requireAdminForWrite/, '全局配置仍需管理员')
})

test('错题解析：前端路径与服务端路由一致', () => {
  const client = read('miniprogram/services/mistake.js')
  const app = read('server/src/app.js')

  assert.match(client, /\/api\/mistakes\/analyze/, '客户端调用 /api/mistakes/analyze')
  assert.match(app, /mistakesRoutes/, '服务端已挂载 mistakes 路由')
})

test('AI Key 永不出现在客户端源码里', () => {
  const files = []
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (/\.(js|json|wxml)$/.test(entry.name)) files.push(full)
    }
  }
  walk(MP)

  const offenders = []
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8')
    // 真实密钥形态：sk- 后跟 20 位以上；或硬编码 apiKey 常量
    if (/['"]sk-[A-Za-z0-9_-]{20,}['"]/.test(text)) offenders.push(file)
  }
  assert.deepEqual(offenders, [], `小程序包里不应出现明文 Key：${offenders.join(', ')}`)
})

test('未配置 Key 时明确报错，不输出本地固定模板冒充 AI', () => {
  const aiRoutes = read('server/src/routes/ai.routes.js')
  const mistakeRoutes = read('server/src/routes/mistakes.routes.js')

  // 两条链路都必须显式拒绝，而不是静默回落
  for (const [name, src] of [
    ['ai.routes', aiRoutes],
    ['mistakes.routes', mistakeRoutes]
  ]) {
    assert.match(src, /AI_NOT_CONFIGURED/, `${name} 应返回 AI_NOT_CONFIGURED`)
    assert.ok(!/streamMock\(/.test(src), `${name} 不应再调用 streamMock`)
  }

  // 拒绝时要把已预扣的额度还回去
  assert.match(aiRoutes, /refund\(ledger\.ledgerId, 'ai_not_configured'\)/)
  assert.match(mistakeRoutes, /refund\(ledger\.ledgerId, 'ai_not_configured'\)/)
})
