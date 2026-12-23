/**
 * 微信小程序侧接口：code 换 openid、稳定版 access_token、手机号解析。
 * session_key 只在内存中使用，不落库、不返回前端。
 */
const config = require('../config')

let tokenCache = { token: null, expiresAt: 0 }

async function wxFetch(url, options) {
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options && options.headers) },
    signal: AbortSignal.timeout(8000)
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || (data.errcode && data.errcode !== 0)) {
    const err = new Error(`WX_API_${data.errcode || res.status}`)
    err.detail = data.errmsg || `HTTP ${res.status}`
    throw err
  }
  return data
}

/**
 * code 换 openid。
 *
 * 开发环境（WX_MOCK=1）行为：
 * - 任意 code 都映射为稳定的开发 openid，不调微信真实接口。
 *   原因：真机 wx.login() 拿到的是真实格式 code（不是 mock_ 开头），
 *   若仍按真实 AppID/Secret 去换，本地演示必然报 WX_API_40013（AppID 无效）。
 * - openid 由 deviceKey（客户端持久化的设备 id）派生，保证同一台设备多次登录是同一个账号，
 *   否则每次都会新建用户，额度/学习数据全部丢失。
 *
 * 生产（WX_MOCK=0）行为：真实调用 jscode2session。
 */
async function code2Session(code, deviceKey = '') {
  if (config.wxMock) {
    // deviceKey 优先；没有则退化为 code 派生，至少保证单次会话内稳定
    const seed = String(deviceKey || code || '').replace(/^mock_/, '').replace(/^dev_/, '')
    const openid = `dev_${seed || 'anon'}`
    return { openid, sessionKey: null, unionid: null }
  }
  const params = new URLSearchParams({
    appid: config.appId,
    secret: config.appSecret,
    js_code: code,
    grant_type: 'authorization_code'
  })
  const data = await wxFetch(`https://api.weixin.qq.com/sns/jscode2session?${params.toString()}`, { method: 'GET' })
  return { openid: data.openid, sessionKey: data.session_key, unionid: data.unionid || null }
}

async function getAccessToken(forceRefresh = false) {
  if (!forceRefresh && tokenCache.token && tokenCache.expiresAt > Date.now() + 60 * 1000) {
    return tokenCache.token
  }
  const data = await wxFetch('https://api.weixin.qq.com/cgi-bin/stable_token', {
    method: 'POST',
    body: JSON.stringify({
      grant_type: 'client_credential',
      appid: config.appId,
      secret: config.appSecret,
      force_refresh: !!forceRefresh
    })
  })
  tokenCache = { token: data.access_token, expiresAt: Date.now() + (data.expires_in || 7200) * 1000 }
  return tokenCache.token
}

/** 一键获取手机号；code 来自 button open-type="getPhoneNumber" */
async function getPhoneNumber(code) {
  if (config.wxMock && String(code).startsWith('mock_phone_')) {
    const tail = String(code).replace('mock_phone_', '') || '13800000000'
    const digits = tail.replace(/\D/g, '').slice(-11)
    return digits.length === 11 ? digits : '13800000000'
  }
  const token = await getAccessToken()
  const data = await wxFetch(`https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=${token}`, {
    method: 'POST',
    body: JSON.stringify({ code })
  })
  const info = data.phone_info || {}
  const phone = info.purePhoneNumber || info.phoneNumber
  if (!phone) throw new Error('WX_PHONE_EMPTY')
  return String(phone)
}

module.exports = { code2Session, getAccessToken, getPhoneNumber }
