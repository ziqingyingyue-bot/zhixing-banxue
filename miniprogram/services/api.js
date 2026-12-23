/**
 * 通用请求封装：统一带 token、超时、错误归一化、401 自动续期。
 * 页面不直接调用 wx.request。
 */
const config = require('../config')
const auth = require('./auth')
const platform = require('../utils/platform')

/**
 * 发一次请求。token 在每次调用时从会话读取（不是模块加载时），
 * 这样重新登录后立刻用上新 token。
 */
function send(options) {
  const session = auth.getSession()
  const method = options.method || 'GET'
  return new Promise((resolve, reject) => {
    wx.request({
      url: config.API_BASE + options.url,
      method,
      data: options.data || {},
      timeout: options.timeout || 15000,
      header: Object.assign(
        {
          'content-type': 'application/json',
          'X-Client-Version': config.VERSION,
          'X-Client-Platform': platform.current()
        },
        session && session.token ? { Authorization: 'Bearer ' + session.token } : {},
        options.header || {}
      ),
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data)
          return
        }
        const err = new Error((res.data && res.data.message) || '请求失败')
        err.statusCode = res.statusCode
        err.code = res.data && res.data.code
        reject(err)
      },
      fail(err) {
        const raw = String((err && (err.errMsg || err.message)) || '')
        const e = new Error(raw || '网络请求失败')
        if (/url not in domain list/i.test(raw)) e.code = 'DOMAIN_BLOCKED'
        else if (/timeout/i.test(raw)) e.code = 'TIMEOUT'
        else e.code = 'NETWORK'
        e.errMsg = raw
        e.raw = err
        reject(e)
      }
    })
  })
}

/**
 * 带 401 自动续期的请求。
 *
 * 为什么需要：token 存在服务端 auth_tokens 表里，本地只缓存 token 字符串。
 * 一旦本地缓存与服务端不一致（清过缓存、换过设备 id、服务端换过库），
 * 所有业务接口都会 401，而页面只会显示「额度读取失败」，看不出是登录态失效。
 * 这里遇到 401 就重新登录一次再重放请求，用户无感。
 *
 * 只对 401 生效，且只重试一次，避免死循环。
 */
function request(options) {
  return send(options).catch((err) => {
    if (!err || err.statusCode !== 401) throw err
    if (options._retried) throw err
    // 重新登录拿新 token，再重放一次
    return auth
      .refreshSession()
      .catch(() => {
        throw err
      })
      .then(() => send(Object.assign({}, options, { _retried: true })))
  })
}

module.exports = {
  // opts 可选：{ timeout } —— 上传图片这类大请求需要更长的超时
  get(url, data, opts) {
    return request(Object.assign({ url, method: 'GET', data }, opts || {}))
  },
  post(url, data, opts) {
    return request(Object.assign({ url, method: 'POST', data }, opts || {}))
  },
  patch(url, data, opts) {
    return request(Object.assign({ url, method: 'PATCH', data }, opts || {}))
  },
  // 自带 Key 的清除接口需要 DELETE
  del(url, data, opts) {
    return request(Object.assign({ url, method: 'DELETE', data }, opts || {}))
  },
  request
}
