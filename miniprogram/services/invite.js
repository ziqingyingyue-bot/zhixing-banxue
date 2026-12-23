/**
 * 邀请：查看自己的邀请码、填写他人的邀请码。
 * 奖励只有 AI 次数，不发佣金、不做多级；邀请码由服务端生成。
 */
const api = require('./api')
const auth = require('./auth')

function requireRemote() {
  if (auth.isRemote()) return null
  const err = new Error('未连接服务端，暂时无法使用邀请功能')
  err.code = 'OFFLINE'
  return err
}

function getMine() {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  return api.get('/api/invite/me').then((body) => (body && body.data) || {})
}

function bind(code) {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  return api.post('/api/invite/bind', { code }).then((body) => (body && body.data) || {})
}

module.exports = { getMine, bind }
