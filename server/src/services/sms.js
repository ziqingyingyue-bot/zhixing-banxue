/**
 * 短信验证码：只存哈希，按手机号限频。
 * provider=mock 时只打印到服务端日志，不把验证码返回给客户端。
 */
const config = require('../config')

async function send(phone, code, scene) {
  if (config.sms.provider === 'mock') {
    // eslint-disable-next-line no-console
    console.log(`[sms:mock] scene=${scene} phone=${phone.slice(0, 3)}****${phone.slice(-4)} code=${code}`)
    return { ok: true, provider: 'mock' }
  }
  // 生产接入云厂商短信（腾讯云/阿里云）：此处保留适配点，不允许静默失败。
  throw new Error('SMS_PROVIDER_NOT_CONFIGURED')
}

module.exports = { send }
