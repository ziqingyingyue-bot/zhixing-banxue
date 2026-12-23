/**
 * 错误处理的响应契约：HTTP 状态码必须能区分「客户端错」「服务端不可用」「程序错误」。
 * 这几条曾经全部落到 500，导致负载均衡无法摘流、客户端也无法按「稍后重试」处理。
 */
const test = require('node:test')
const assert = require('node:assert')

const express = require('express')
const { errorHandler, notFound } = require('../src/middleware/error')

function buildApp(route, handler) {
  const app = express()
  app.use(express.json({ limit: '1kb' }))
  app[route.method || 'post'](route.path, handler)
  app.use(notFound)
  app.use(errorHandler)
  return app
}

function request(app, { method = 'POST', path = '/x', body = '', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const port = server.address().port
      const payload = typeof body === 'string' ? body : JSON.stringify(body)
      const req = require('http').request(
        { host: '127.0.0.1', port, path, method, headers: { 'content-type': 'application/json', ...headers } },
        (res) => {
          let text = ''
          res.on('data', (c) => (text += c))
          res.on('end', () => {
            server.close()
            let json = null
            try {
              json = JSON.parse(text)
            } catch (_) {
              /* 保持 null，由断言报错 */
            }
            resolve({ status: res.statusCode, json })
          })
        }
      )
      req.on('error', (err) => {
        server.close()
        reject(err)
      })
      req.end(payload)
    })
  })
}

test('请求体超过上限返回 413 而不是 500', async () => {
  const app = buildApp({ path: '/x' }, (req, res) => res.json({ ok: true }))
  const res = await request(app, { body: { big: 'a'.repeat(4000) } })
  assert.equal(res.status, 413)
  assert.equal(res.json.code, 'PAYLOAD_TOO_LARGE')
})

test('数据库连接被拒返回 503，且不外泄原始错误', async () => {
  const app = buildApp({ path: '/x' }, () => {
    throw Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3306'), { code: 'ECONNREFUSED' })
  })
  const res = await request(app, { body: {} })
  assert.equal(res.status, 503)
  assert.equal(res.json.code, 'DB_UNAVAILABLE')
  assert.ok(!JSON.stringify(res.json).includes('3306'), '响应体不应包含内部地址')
})

test('连接被中断同样归属 503', async () => {
  const app = buildApp({ path: '/x' }, () => {
    throw Object.assign(new Error('Connection lost'), { code: 'PROTOCOL_CONNECTION_LOST' })
  })
  const res = await request(app, { body: {} })
  assert.equal(res.status, 503)
})

test('真正的程序错误仍然是 500', async () => {
  const app = buildApp({ path: '/x' }, () => {
    throw new TypeError('boom')
  })
  const res = await request(app, { body: {} })
  assert.equal(res.status, 500)
  assert.equal(res.json.code, 'INTERNAL_ERROR')
})

test('畸形 JSON 返回 400', async () => {
  const app = buildApp({ path: '/x' }, (req, res) => res.json({ ok: true }))
  const res = await request(app, { body: '{oops' })
  assert.equal(res.status, 400)
  assert.equal(res.json.code, 'INVALID_PARAM')
})

test('未知路由返回 404', async () => {
  const app = buildApp({ path: '/x' }, (req, res) => res.json({ ok: true }))
  const res = await request(app, { path: '/nope' })
  assert.equal(res.status, 404)
  assert.equal(res.json.code, 'NOT_FOUND')
})
