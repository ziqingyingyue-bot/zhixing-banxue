/**
 * 手机号加密、哈希、脱敏与单号生成。
 * 约定：phone_enc 用 AES-256-GCM；phone_hash = sha256(salt + phone)；日志只打脱敏号。
 */
const crypto = require('crypto')

// 密钥/盐默认取 config；延迟 require 避免与 config 加载顺序耦合。
// 调用方可以显式传入（测试用），不传时不会静默用到 undefined 导致 createCipheriv 抛错。
function resolveKey(key) {
  if (key) return key
  return require('../config').phone.key
}

function resolveSalt(salt) {
  if (salt) return salt
  return require('../config').phone.salt
}

function encryptPhone(phone, key) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', resolveKey(key), iv)
  const data = Buffer.concat([cipher.update(String(phone), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, data]) // iv(12) + tag(16) + ciphertext
}

function decryptPhone(blob, key) {
  if (!blob) return null
  const buf = Buffer.isBuffer(blob) ? blob : Buffer.from(blob)
  const iv = buf.subarray(0, 12)
  const tag = buf.subarray(12, 28)
  const data = buf.subarray(28)
  const decipher = crypto.createDecipheriv('aes-256-gcm', resolveKey(key), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

function hashPhone(phone, salt) {
  return crypto.createHash('sha256').update(`${resolveSalt(salt)}:${phone}`).digest('hex')
}

function maskPhone(phone) {
  if (!phone || phone.length !== 11) return null
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

function randomId(prefix = '') {
  const ts = new Date()
  const pad = (n, l = 2) => String(n).padStart(l, '0')
  const stamp = `${ts.getFullYear()}${pad(ts.getMonth() + 1)}${pad(ts.getDate())}${pad(ts.getHours())}${pad(
    ts.getMinutes()
  )}${pad(ts.getSeconds())}`
  return `${prefix}${stamp}${crypto.randomBytes(4).toString('hex')}`
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex')
}

module.exports = {
  encryptPhone,
  decryptPhone,
  hashPhone,
  maskPhone,
  hashToken,
  randomId,
  sha256
}
