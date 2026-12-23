/**
 * 邀请码与脱敏的纯函数。
 * 字符集去掉 0/O/1/I 等易混字符；只允许服务端生成，客户端不构造。
 */
const crypto = require('crypto')

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LEN = 6
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/

function randomChar() {
  return ALPHABET[crypto.randomInt(0, ALPHABET.length)]
}

function newInviteCode(length = CODE_LEN) {
  let out = ''
  for (let i = 0; i < length; i += 1) out += randomChar()
  return out
}

/** 用户输入归一化：去空格、转大写；不合法返回空串 */
function normalizeCode(input) {
  if (typeof input !== 'string') return ''
  const code = input.replace(/\s+/g, '').toUpperCase()
  return CODE_RE.test(code) ? code : ''
}

function maskOpenid(openid) {
  if (!openid) return ''
  const text = String(openid)
  if (text.length <= 6) return text.slice(0, 2) + '***'
  return text.slice(0, 4) + '***' + text.slice(-2)
}

module.exports = { ALPHABET, CODE_LEN, CODE_RE, newInviteCode, normalizeCode, maskOpenid }
