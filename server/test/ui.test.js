/**
 * 网页版答疑页的路由测试：起一个临时端口，验证静态页正常返回、
 * 非法会话 ID 被拒、/ui 会跳到 /ui/chat/demo。
 * 只测路由与页面内容，不发起真实 AI 请求（那部分由 scripts/smoke-db.js 与服务端单测覆盖）。
 */
const test = require('node:test')
const assert = require('node:assert')
const app = require('../src/app')

let server
let base

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}`
      resolve()
    })
  })
})

test.after(async () => {
  await new Promise((resolve) => server.close(resolve))
})

test('GET /ui/chat/:id 返回页面，带关键钩子', async () => {
  const res = await fetch(`${base}/ui/chat/demo`)
  const html = await res.text()
  assert.strictEqual(res.status, 200)
  assert.match(res.headers.get('content-type'), /text\/html/)
  // 页面必须自己完成静默登录并调用流式接口，这两条是契约
  assert.ok(html.includes('/api/auth/login'), '应包含静默登录调用')
  assert.ok(html.includes('/api/ai/chat'), '应包含 AI 流式接口调用')
  assert.ok(html.includes('AI 辅助生成'), '应带 AI 标识')
  assert.ok(html.includes('行知伴学'), '应带项目名')
  assert.ok(html.includes('application/x-ndjson') === false)
  assert.ok(html.includes("frame.t === 'delta'"), '应按 NDJSON 帧渲染')
})

test('GET /ui/chat/:id 对非法会话 ID 返回 400', async () => {
  const res = await fetch(`${base}/ui/chat/${encodeURIComponent('../etc/passwd')}`)
  assert.strictEqual(res.status, 400)
  assert.match(await res.text(), /会话 ID/)
})

test('GET /ui/chat/:id 接受 64 位内的合法 ID', async () => {
  const ok = await fetch(`${base}/ui/chat/${'a'.repeat(64)}`)
  assert.strictEqual(ok.status, 200)
  const tooLong = await fetch(`${base}/ui/chat/${'a'.repeat(65)}`)
  assert.strictEqual(tooLong.status, 400)
})

test('GET /ui 跳到默认会话页', async () => {
  const res = await fetch(`${base}/ui`, { redirect: 'manual' })
  assert.strictEqual(res.status, 302)
  assert.strictEqual(res.headers.get('location'), '/ui/chat/demo')
})

test('页面不暴露服务端密钥或环境变量', async () => {
  const html = await (await fetch(`${base}/ui/chat/demo`)).text()
  assert.ok(!/DSH_API_KEY|WXPAY_|JWT_SECRET|PHONE_ENC_KEY/.test(html))
})
