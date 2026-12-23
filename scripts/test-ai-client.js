/**
 * 模拟小程序端各种失败场景，验证错误分类与流式兼容。
 * 运行：node scripts/test-ai-client.js
 */
const path = require('path')

const MP = path.join(__dirname, '..', 'miniprogram')

function loadAi(requestImpl) {
  for (const k of Object.keys(require.cache)) if (k.includes('miniprogram')) delete require.cache[k]
  const store = new Map()
  global.wx = {
    getStorageSync: (k) => (store.has(k) ? store.get(k) : ''),
    setStorageSync: (k, v) => store.set(k, v),
    removeStorageSync: (k) => store.delete(k),
    getDeviceInfo: () => ({ platform: 'devtools' }),
    getSystemInfoSync: () => ({ platform: 'devtools' }),
    request: requestImpl
  }
  store.set('zx_session', { token: 'tok', remote: true, expiresAt: Date.now() + 3600000 })
  return require(path.join(MP, 'services', 'ai.js'))
}

function run(label, requestImpl, expectCode) {
  return new Promise((resolve) => {
    const ai = loadAi(requestImpl)
    let settled = false
    const done = (result) => {
      if (settled) return
      settled = true
      const ok = result.code === expectCode
      console.log(`  ${ok ? '✓' : '✗'} ${label.padEnd(28)} -> ${result.code}${ok ? '' : ` (期望 ${expectCode})`}`)
      resolve(ok)
    }
    try {
      ai.ask({
        question: '测试',
        sessionId: 's1',
        history: [],
        onFrame: () => {},
        onDone: () => done({ code: 'OK' }),
        onError: (err) => done({ code: err.code })
      })
    } catch (err) {
      done({ code: 'THREW:' + err.message })
    }
    setTimeout(() => done({ code: 'NO_CALLBACK' }), 3000)
  })
}

async function main() {
  const results = []

  // 1) 域名未加白名单
  results.push(
    await run(
      '域名被拦截',
      (opts) => {
        setTimeout(() => opts.fail({ errMsg: 'request:fail url not in domain list' }), 0)
        return { abort() {}, onChunkReceived() {} }
      },
      'DOMAIN_BLOCKED'
    )
  )

  // 2) 请求超时
  results.push(
    await run(
      '超时',
      (opts) => {
        setTimeout(() => opts.fail({ errMsg: 'request:fail timeout' }), 0)
        return { abort() {}, onChunkReceived() {} }
      },
      'TIMEOUT'
    )
  )

  // 3) 服务器连不上（真机常见）
  results.push(
    await run(
      '连接被拒',
      (opts) => {
        setTimeout(() => opts.fail({ errMsg: 'request:fail connect ECONNREFUSED 192.168.0.101:3000' }), 0)
        return { abort() {}, onChunkReceived() {} }
      },
      'NETWORK'
    )
  )

  // 4) 服务端 503 未配置 AI
  results.push(
    await run(
      '服务端未配置',
      (opts) => {
        setTimeout(
          () =>
            opts.success({
              statusCode: 503,
              data: { ok: false, code: 'AI_NOT_CONFIGURED', message: 'AI 服务尚未接入' }
            }),
          0
        )
        return { abort() {}, onChunkReceived() {} }
      },
      'AI_NOT_CONFIGURED'
    )
  )

  // 5) 正常流式：chunk 分片返回
  results.push(
    await run(
      '正常流式',
      (opts) => {
        let cb = null
        // 第一个 chunk 延后到回调注册之后再推，模拟真实网络到达顺序
        setTimeout(() => {
          if (!cb) return
          const push = (text) => cb({ data: new TextEncoder().encode(text).buffer })
          push('{"t":"meta","model":"deepseek-chat"}\n')
          push('{"t":"delta","text":"你好"}\n')
          push('{"t":"done","usage":{}}\n')
        }, 30)
        return {
          abort() {},
          onChunkReceived(fn) {
            cb = fn
          }
        }
      },
      'OK'
    )
  )

  // 6) 兼容：不支持 chunk，整包回在 success
  results.push(
    await run(
      '无chunk整包返回',
      (opts) => {
        setTimeout(
          () =>
            opts.success({
              statusCode: 200,
              data: '{"t":"meta"}\n{"t":"delta","text":"你好"}\n{"t":"done"}\n'
            }),
          0
        )
        return { abort() {} } // 故意不提供 onChunkReceived
      },
      'OK'
    )
  )

  const passed = results.filter(Boolean).length
  console.log(`\n${passed}/${results.length} 通过`)
  process.exit(passed === results.length ? 0 : 1)
}

main()
