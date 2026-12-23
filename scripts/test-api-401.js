/**
 * 401 自动续期验证。
 * 运行：node scripts/test-api-401.js
 *
 * 背景：token 存服务端 auth_tokens 表，本地只缓存字符串。
 * 清缓存 / 换设备 id / 服务端换库后，本地 token 会失效，所有业务接口 401，
 * 页面上只显示「额度读取失败」。这里验证 App 会自动重新登录并重放请求。
 */
const path = require('path')
const MP = path.join(__dirname, '..', 'miniprogram')

function scenario(label, opts) {
  return new Promise((resolve) => {
    for (const k of Object.keys(require.cache)) if (k.includes('miniprogram')) delete require.cache[k]
    const store = new Map()
    let loginCount = 0
    let apiCalls = 0
    let currentToken = 'old-token'

    global.wx = {
      getStorageSync: (k) => (store.has(k) ? store.get(k) : ''),
      setStorageSync: (k, v) => store.set(k, v),
      removeStorageSync: (k) => store.delete(k),
      getDeviceInfo: () => ({ platform: 'android' }),
      getSystemInfoSync: () => ({ platform: 'android' }),
      login: (o) => o.success({ code: 'x' }),
      request(req) {
        const url = req.url
        if (url.indexOf('/api/auth/login') >= 0) {
          loginCount += 1
          currentToken = 'new-token-' + loginCount
          setTimeout(
            () =>
              req.success({
                statusCode: 200,
                data: { ok: true, data: { token: currentToken, expiresIn: 604800, user: { id: 1, status: 'guest' } } }
              }),
            0
          )
          return { abort() {} }
        }
        apiCalls += 1
        const auth = String(req.header.Authorization || '')
        const useToken = auth.replace('Bearer ', '')
        const okNow = opts.okWhen(useToken, apiCalls)
        setTimeout(() => {
          if (okNow) {
            req.success({ statusCode: 200, data: { ok: true, data: { items: [], vip: {} } } })
          } else {
            req.success({ statusCode: 401, data: { ok: false, code: 'AUTH_REQUIRED', message: '登录已过期' } })
          }
        }, 0)
        return { abort() {} }
      }
    }

    store.set('zx_session', { token: 'old-token', remote: true, expiresAt: Date.now() + 86400000 })
    const api = require(path.join(MP, 'services', 'api.js'))

    api
      .get('/api/me/entitlements')
      .then(() => {
        // 注意用 ?? 而不是 ||：expectLogins 可能是 0，`0 || 1` 会误判成 1
        const expected = opts.expectLogins === undefined ? 1 : opts.expectLogins
        const pass = opts.expectOk && loginCount === expected
        console.log(`  ${pass ? '✓' : '✗'} ${label}`)
        console.log(`      登录 ${loginCount} 次(期望 ${expected}), 业务请求 ${apiCalls} 次`)
        resolve(pass)
      })
      .catch((e) => {
        const pass = !opts.expectOk
        console.log(`  ${pass ? '✓' : '✗'} ${label}`)
        console.log(`      失败(${e.code || e.statusCode}), 登录 ${loginCount} 次, 业务请求 ${apiCalls} 次`)
        resolve(pass)
      })
  })
}

async function main() {
  const results = []

  results.push(
    await scenario('旧 token 401 → 自动重登 → 成功', {
      okWhen: (token, calls) => token !== 'old-token',
      expectOk: true,
      expectLogins: 1
    })
  )

  results.push(
    await scenario('首次就 200 → 不触发重登', {
      okWhen: () => true,
      expectOk: true,
      expectLogins: 0
    })
  )

  results.push(
    await scenario('重登后仍 401 → 只重试一次就失败', {
      okWhen: () => false,
      expectOk: false
    })
  )

  const passed = results.filter(Boolean).length
  console.log(`\n${passed}/${results.length} 通过`)
  process.exit(passed === results.length ? 0 : 1)
}

main()
