/**
 * 静默会话（真实版）：
 * wx.login → 后端 /api/auth/login → 服务端签发 token。
 * openid / session_key 永不下发到客户端；本地只保存 token 与脱敏用户信息。
 * 服务端不可达且 config.MOCK=true 时退化为本地演示会话，不阻塞界面。
 */
const config = require('../config')
const storage = require('./storage')
const uid = require('../utils/id')

const DEVICE_KEY = 'zx_device_id'
let pending = null
/** 最近一次服务端登录失败原因；正常登录后被清空 */
let lastLoginError = null

function wxLogin() {
  return new Promise((resolve, reject) => {
    wx.login({
      success(res) {
        if (res.code) resolve(res.code)
        else reject(new Error('wx.login 未返回 code'))
      },
      fail: reject
    })
  })
}

function deviceId() {
  let id = storage.get(DEVICE_KEY)
  if (!id) {
    id = uid.uid('dev_')
    storage.set(DEVICE_KEY, id)
  }
  return id
}

function normalizeLogin(data) {
  const user = data.user || {}
  return {
    token: data.token,
    expiresAt: Date.now() + Number(data.expiresIn || 604800) * 1000,
    userId: user.id,
    role: user.role || 'user',
    user,
    phoneMasked: user.phone || '',
    formal: user.status === 'formal',
    remote: true
  }
}

function localSession(code) {
  return {
    token: 'local.' + Date.now().toString(36),
    userId: 'local_' + Math.random().toString(36).slice(2, 8),
    role: 'guest',
    user: { status: 'guest', nickname: '' },
    phoneMasked: '',
    formal: false,
    remote: false,
    loginCode: code
  }
}

function remoteLogin(code) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: config.API_BASE + '/api/auth/login',
      method: 'POST',
      timeout: 8000,
      data: { code, deviceId: deviceId() },
      header: { 'content-type': 'application/json' },
      success(res) {
        const body = res.data || {}
        if (res.statusCode >= 200 && res.statusCode < 300 && body.ok) {
          resolve(normalizeLogin(body.data))
        } else {
          const err = new Error(body.message || '登录失败')
          err.code = body.code
          err.statusCode = res.statusCode
          reject(err)
        }
      },
      fail: reject
    })
  })
}

function ensureSession() {
  if (pending) return pending

  const cached = storage.get(config.SESSION_KEY)
  if (cached && cached.token && (!cached.expiresAt || cached.expiresAt > Date.now() + 60 * 1000)) {
    // 只复用「服务端签发」的会话。
    // 本地兜底会话（remote:false / token 以 local. 开头）不能复用：否则改了 API_BASE
    // 或修好网络后，页面上永远是旧的离线态，永远不重试登录。
    const isRemoteSession = cached.remote && !String(cached.token).startsWith('local.')
    if (isRemoteSession) return Promise.resolve(cached)
    storage.remove(config.SESSION_KEY)
  }

  pending = wxLogin()
    .then((code) =>
      remoteLogin(code).catch((err) => {
        if (config.MOCK) {
          // 不静默吞掉失败：把真实原因记下来，供「我的」页展示排查
          // （此前这里直接返回本地会话，页面只显示「未连接服务端」，看不出是超时还是域名被拦）
          lastLoginError = err
          if (typeof console !== 'undefined' && console.warn) {
            console.warn('[auth] 服务端登录失败，回退本地会话：', err && (err.errMsg || err.message), err && err.statusCode)
          }
          return localSession(code)
        }
        throw err
      })
    )
    .then((session) => {
      storage.set(config.SESSION_KEY, session)
      if (session.remote) lastLoginError = null
      pending = null
      return session
    })
    .catch((err) => {
      pending = null
      throw err
    })

  return pending
}

/** 最近一次服务端登录失败的原因（null 表示没失败过），供页面诊断展示 */
function loginError() {
  return lastLoginError
}

/**
 * 把登录失败原因压成一句可读文案，直接显示在页面上。
 *
 * 为什么需要：没有这句，所有失败在界面上都只是「未连接服务端」，
 * 分不清是域名被拦、超时还是服务端没起来 —— 排查全靠猜。
 */
function loginErrorText() {
  const err = lastLoginError
  if (!err) return ''
  const raw = String(err.errMsg || err.message || '')
  if (/url not in domain list/i.test(raw)) return '域名未加入白名单'
  if (/timeout/i.test(raw)) return '请求超时'
  if (/ssl|TLS|certificate/i.test(raw)) return 'HTTPS 证书问题'
  if (/connect|refused|EHOSTUNREACH|ENETUNREACH/i.test(raw)) return '连不上服务器'
  if (err.statusCode) return '服务端返回 ' + err.statusCode
  if (raw) return raw.slice(0, 40)
  return ''
}

/** 强制走一次服务端登录（绑定手机号合并账号、token 过期时用） */
function refreshSession() {
  pending = null
  storage.remove(config.SESSION_KEY)
  return ensureSession()
}

function getSession() {
  return storage.get(config.SESSION_KEY, null)
}

function isRemote() {
  const session = getSession()
  return !!(session && session.remote && session.token && !String(session.token).startsWith('local.'))
}

function updateSession(patch) {
  const next = Object.assign({}, getSession() || {}, patch)
  storage.set(config.SESSION_KEY, next)
  return next
}

function clearSession() {
  pending = null
  storage.remove(config.SESSION_KEY)
}

module.exports = {
  ensureSession,
  refreshSession,
  getSession,
  isRemote,
  updateSession,
  clearSession,
  deviceId,
  loginError,
  loginErrorText
}
