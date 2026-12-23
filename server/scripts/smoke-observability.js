/**
 * 观测性冒烟：健康、就绪、指标鉴权、AI 守卫。
 * 用法：BASE=http://127.0.0.1:3000 METRICS_TOKEN=xxx node scripts/smoke-observability.js
 * 无数据库时 /api/ready 预期 503。
 */
const base = process.env.BASE || 'http://127.0.0.1:3000'
const token = process.env.METRICS_TOKEN || ''

async function call(path, options = {}) {
  const res = await fetch(base + path, options)
  let body = null
  try {
    body = await res.json()
  } catch (_) {
    /* 非 JSON 忽略 */
  }
  return { status: res.status, body }
}

async function main() {
  const results = []
  const health = await call('/api/health')
  results.push(['health', health.status === 200 && health.body && health.body.data.status === 'up'])
  results.push(['health.circuit', !!(health.body && health.body.data.circuit)])

  const ready = await call('/api/ready')
  results.push(['ready', [200, 503].includes(ready.status)])

  const noToken = await call('/api/metrics')
  results.push(['metrics.unknown', noToken.status === 404 || (token ? noToken.status === 401 : false)])

  if (token) {
    const denied = await call('/api/metrics', { headers: { 'x-metrics-token': 'wrong' } })
    results.push(['metrics.denied', denied.status === 401])
    const ok = await call('/api/metrics', { headers: { 'x-metrics-token': token } })
    results.push(['metrics.ok', ok.status === 200 && ok.body.data.metrics.counters.http_requests_total >= 1])
    results.push(['metrics.alerts', Array.isArray(ok.body.data.alerts)])
  }

  const ai = await call('/api/ai/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question: '测试', request_id: 'req_abc12345' })
  })
  results.push(['ai.auth', ai.status === 401 && ai.body.code === 'AUTH_REQUIRED'])

  let failed = 0
  for (const [name, pass] of results) {
    if (!pass) failed += 1
    console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`)
  }
  console.log(`\n${results.length - failed}/${results.length} passed`)
  if (failed) process.exit(1)
}

main().catch((err) => {
  console.error('ERR', err.message)
  process.exit(1)
})
