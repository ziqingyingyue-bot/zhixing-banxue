/**
 * 轻量 JWT（HS256），避免为一个签名引入依赖。
 * 载荷只放 uid / role / jti，不放手机号、openid。
 */
const crypto = require('crypto')

function b64url(input) {
  return Buffer.from(input).toString('base64url')
}

function sign(payload, secret, ttlSeconds = 604800) {
  const header = { alg: 'HS256', typ: 'JWT' }
  const now = Math.floor(Date.now() / 1000)
  const body = { ...payload, iat: now, exp: now + ttlSeconds }
  const head = b64url(JSON.stringify(header))
  const data = b64url(JSON.stringify(body))
  const sig = crypto.createHmac('sha256', secret).update(`${head}.${data}`).digest('base64url')
  return `${head}.${data}.${sig}`
}

function verify(token, secret) {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [head, data, sig] = parts
  const expected = crypto.createHmac('sha256', secret).update(`${head}.${data}`).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  let payload
  try {
    payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'))
  } catch (_) {
    return null
  }
  if (!payload || typeof payload.exp !== 'number') return null
  if (payload.exp * 1000 <= Date.now()) return null
  return payload
}

function newJti() {
  return crypto.randomBytes(16).toString('hex')
}

module.exports = { sign, verify, newJti }
