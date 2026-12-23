/**
 * 鉴权：HTTP Bearer JWT + 数据库吊销校验。
 * 只信任服务端签发的 token；不解析前端传来的 openid。
 */
const db = require('../db')
const config = require('../config')
const { verify } = require('../lib/jwt')
const { hashToken } = require('../lib/crypto')
const { AppError, ERR } = require('../lib/errors')

const USER_FIELDS = 'u.id, u.openid, u.role, u.status, u.nickname, u.avatar_url, u.formal_at, u.phone_hash, u.created_at'

async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || ''
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
    if (!token) throw new AppError('AUTH_REQUIRED', '请先登录', 401)

    let payload
    try {
      payload = verify(token, config.jwt.secret)
    } catch (err) {
      // 真机排查用：token 解不开时记下长度与前缀，不记完整 token
      // eslint-disable-next-line no-console
      console.log(`[auth:401] verify-failed path=${req.path} tokenLen=${token.length} prefix=${token.slice(0, 12)}`)
      throw new AppError('AUTH_REQUIRED', '登录已过期，请重新进入小程序', 401)
    }

    const row = await db.queryOne(
      `SELECT ${USER_FIELDS}, t.id AS token_id, t.revoked_at, t.expires_at, t.jti
         FROM auth_tokens t
         JOIN users u ON u.openid = t.openid
        WHERE t.token_hash = ? AND t.jti = ?
        LIMIT 1`,
      [hashToken(token), payload.jti || '']
    )
    if (!row || row.revoked_at) {
      // eslint-disable-next-line no-console
      console.log(`[auth:401] no-row path=${req.path} jti=${payload.jti || '-'} found=${row ? 'yes' : 'no'}`)
      throw new AppError('AUTH_REQUIRED', '登录已失效，请重新进入小程序', 401)
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) throw new AppError('AUTH_REQUIRED', '登录已过期', 401)
    if (row.status === 'deleted') throw new AppError('ACCOUNT_DELETED', '账号已注销', 403)

    req.user = row
    req.openid = row.openid
    req.auth = { tokenId: row.token_id, jti: row.jti }
    next()
  } catch (err) {
    next(err)
  }
}

/** 需要正式账号的操作（云同步、退款、注销） */
function requireFormal(req, res, next) {
  if (!req.user || !req.user.formal_at) {
    return next(new AppError('FORBIDDEN', '该功能需要绑定手机号后使用', 403))
  }
  next()
}

module.exports = { auth, requireFormal }
