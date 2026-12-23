/**
 * 启动冒烟：不接数据库，只验证路由挂载与鉴权守卫。
 * 用法：BASE=http://127.0.0.1:3005 node scripts/smoke-ai.js
 */
const base = process.env.BASE || 'http://127.0.0.1:3002'

async function expectStatus(path, options, status) {
  const res = await fetch(base + path, options)
  const text = await res.text()
  let body = null
  try {
    body = JSON.parse(text)
  } catch (_) {
    /* 非 JSON 也打印原文 */
  }
  const code = body && body.code
  const pass = res.status === status && (status >= 400 ? typeof code === 'string' : true)
  console.log(`${pass ? 'PASS' : 'FAIL'} ${options.method || 'GET'} ${path} -> ${res.status} ${code || ''}`)
  if (!pass) console.log('  body', text.slice(0, 200))
  return pass
}

async function main() {
  const health = await fetch(base + '/api/health')
  const healthBody = await health.json()
  console.log(`${health.ok && healthBody.ok ? 'PASS' : 'FAIL'} GET /api/health -> ${health.status}`)

  const results = []
  results.push(await expectStatus('/api/ai/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question: '测试', request_id: 'req_abc12345' })
  }, 401))
  results.push(await expectStatus('/api/sync/state', {}, 401))
  results.push(await expectStatus('/api/invite/me', {}, 401))

  if (health.ok && results.every(Boolean)) {
    console.log('PASS all route guards')
    return
  }
  process.exit(1)
}

main().catch((err) => {
  console.error('ERR', err.message)
  process.exit(1)
})
