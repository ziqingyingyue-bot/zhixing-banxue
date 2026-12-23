/**
 * 账号：按需绑定手机号（getPhoneNumber 一键 / 短信验证码兜底）、资料、导出、注销。
 * 所有请求带服务端 token；token 由后端签发，openid/session_key 不下发。
 */
const api = require('./api')
const auth = require('./auth')

function requireRemote() {
  if (auth.isRemote()) return null
  const err = new Error('未连接服务端，暂时无法使用账号功能')
  err.code = 'OFFLINE'
  return err
}

function applyBind(body) {
  const data = (body && body.data) || {}
  const user = data.user || {}
  auth.updateSession({
    token: data.token,
    expiresAt: Date.now() + Number(data.expiresIn || 604800) * 1000,
    user,
    formal: user.status === 'formal',
    phoneMasked: user.phone || ''
  })
  return data
}

function getProfile() {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  return api.get('/api/me/profile').then((body) => body.data.user)
}

function updateProfile(patch) {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  return api.patch('/api/me/profile', patch).then((body) => {
    auth.updateSession({ user: body.data.user })
    return body.data.user
  })
}

/** 一键绑定：code 来自 <button open-type="getPhoneNumber"> 的 e.detail.code */
function bindWithWxCode(code) {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  if (!code) {
    const e = new Error('未获得手机号授权')
    e.code = 'PHONE_DENIED'
    return Promise.reject(e)
  }
  return api.post('/api/auth/bind-phone', { getPhoneCode: code }).then(applyBind)
}

/** 拒绝授权后的手动输入兜底 */
function sendSmsCode(phone) {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  return api.post('/api/auth/phone/send-code', { phone, scene: 'bind' }).then((body) => body.data)
}

function bindWithSms(phone, smsCode) {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  return api.post('/api/auth/bind-phone', { phone, smsCode }).then(applyBind)
}

function exportData() {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  return api.get('/api/me/export').then((body) => body.data)
}

function requestDeletion() {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  return api.post('/api/me/delete').then((body) => body.data)
}

function cancelDeletion() {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  return api.post('/api/me/delete/cancel').then((body) => body.data)
}

function deletionStatus() {
  if (!auth.isRemote()) return Promise.resolve({ cooling: false })
  return api.get('/api/me/delete/status').then((body) => body.data)
}

function logout() {
  return api
    .post('/api/auth/logout')
    .catch(() => null)
    .then(() => {
      auth.clearSession()
      return true
    })
}

module.exports = {
  getProfile,
  updateProfile,
  bindWithWxCode,
  sendSmsCode,
  bindWithSms,
  exportData,
  requestDeletion,
  cancelDeletion,
  deletionStatus,
  logout
}
