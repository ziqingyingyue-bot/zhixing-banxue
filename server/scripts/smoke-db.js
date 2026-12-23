/**
 * 端到端冒烟（需要真实 MySQL 与已跑完迁移的服务端）。
 * 覆盖：静默登录 → 绑定手机号 → 下单 → 模拟支付 → 权益发放 → 退款 → 权益回收 → 云同步 → 邀请码。
 * 用法：先启动服务端，然后
 *   BASE=http://127.0.0.1:3000 node scripts/smoke-db.js
 * 前置：WX_MOCK=1、PAY_MOCK=1、SMS_PROVIDER=mock（开发默认值）。
 * 说明：脚本会在库里留下一条已退款订单与一个正式账号，重复执行不冲突（每次用新的 openid）。
 */
const base = process.env.BASE || 'http://127.0.0.1:3000'
const runId = Date.now().toString(36)

let failed = 0
function check(name, pass, detail) {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' ' + detail : ''}`)
  if (!pass) failed += 1
  return pass
}

async function call(method, path, { body, token } = {}) {
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`
  const res = await fetch(base + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch (_) {
    /* 非 JSON 保留原文 */
  }
  return { status: res.status, json, text }
}

async function main() {
  const health = await call('GET', '/api/health')
  check('GET /api/health', health.status === 200 && health.json.ok)

  const ready = await call('GET', '/api/ready')
  check('GET /api/ready 数据库就绪', ready.status === 200 && ready.json.data.db === 'up')
  if (ready.status !== 200) {
    console.error('  数据库未就绪，先执行 npm run db init / npm run migrate')
    process.exit(1)
  }

  const login = await call('POST', '/api/auth/login', { body: { code: `mock_smoke_${runId}`, deviceId: 'smoke' } })
  const token = login.json && login.json.data && login.json.data.token
  check('静默登录', login.status === 200 && !!token)
  if (!token) process.exit(1)

  const phone = '137' + String(Date.now()).slice(-8)
  const sent = await call('POST', '/api/auth/phone/send-code', { body: { phone, scene: 'bind' }, token })
  check('发送验证码', sent.status === 200 && !!sent.json.data.devCode, `devCode=${sent.json.data && sent.json.data.devCode}`)

  const bound = await call('POST', '/api/auth/bind-phone', {
    body: { phone, smsCode: sent.json.data.devCode, deviceId: 'smoke' },
    token
  })
  const user = bound.json && bound.json.data && bound.json.data.user
  check('绑定手机号 → 正式账号', bound.status === 200 && user && user.status === 'formal', user ? `status=${user.status}` : '')

  const products = await call('GET', '/api/products', { token })
  const items = (products.json && products.json.data.items) || []
  check('商品列表（种子数据）', products.status === 200 && items.length > 0, `count=${items.length}`)

  const product = items[0]
  const order = await call('POST', '/api/orders', { body: { productId: product.id, requestId: `req_smoke_${runId}` }, token })
  const created = order.json && order.json.data && order.json.data.order
  check('下单', order.status === 201 && !!created, created ? created.orderNo : '')
  if (!created) process.exit(1)

  const paid = await call('POST', '/api/pay/mock-pay', { body: { orderNo: created.orderNo, amountCents: created.amountCents }, token })
  check('模拟支付', paid.status === 200 && paid.json.data.fulfilled)

  const afterPay = await call('GET', '/api/me/quotas', { token })
  const vipAfterPay = afterPay.json.data.vip
  check('支付后会员生效', vipAfterPay.active === true, `validTo=${vipAfterPay.validTo}`)

  // 云同步是会员权益，必须在退款前验证；条目字段为 { resource, id, updatedAt, deleted, payload }
  const syncPush = await call('POST', '/api/sync/push', {
    body: {
      items: [
        {
          resource: 'mistake',
          id: `m_smoke_${runId}`,
          payload: { subject: 'math', question: 'smoke' },
          deleted: false,
          updatedAt: new Date().toISOString()
        }
      ]
    },
    token
  })
  const accepted = syncPush.json && syncPush.json.data && syncPush.json.data.accepted
  check('云同步上传（会员权益）', syncPush.status === 200 && accepted === 1, `accepted=${accepted}`)

  const pull = await call('GET', '/api/sync/pull', { token })
  check('云同步拉取', pull.status === 200 && Array.isArray(pull.json.data.items))

  const refund = await call('POST', `/api/orders/${created.orderNo}/refund`, { body: { reason: 'smoke' }, token })
  check('退款', refund.status === 200 && refund.json.data.refund.status === 'success')

  const afterRefund = await call('GET', '/api/me/quotas', { token })
  check('退款后会员回收', afterRefund.json.data.vip.active === false)

  const invite = await call('GET', '/api/invite/me', { token })
  const code = invite.json && invite.json.data && invite.json.data.code
  check('邀请码生成', invite.status === 200 && typeof code === 'string' && code.length === 6, `code=${code}`)

  const metrics = await call('GET', '/api/metrics')
  check('指标接口未配置 token 时 404', metrics.status === 404)

  if (failed) {
    console.log(`FAIL ${failed} 项未通过`)
    process.exit(1)
  }
  console.log('PASS 端到端冒烟全部通过（真实 MySQL）')
}

main().catch((err) => {
  console.error('ERR', err.message)
  process.exit(1)
})
