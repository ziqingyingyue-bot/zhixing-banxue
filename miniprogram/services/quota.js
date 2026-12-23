/**
 * 本地额度（mock）：免费用户每日 20 次，跨天自动重置。
 * 真实环境由后端 /api/quota 返回，扣减在服务端事务内完成，客户端只读展示。
 */
const config = require('../config')
const storage = require('./storage')

function todayStr() {
  const d = new Date()
  const m = d.getMonth() + 1
  const day = d.getDate()
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day)
}

function get() {
  const cache = storage.get(config.QUOTA_KEY, null)
  if (!cache || cache.date !== todayStr()) {
    const fresh = { date: todayStr(), used: 0, total: config.QUOTA.FREE_DAILY }
    storage.set(config.QUOTA_KEY, fresh)
    return fresh
  }
  return cache
}

function remaining() {
  const q = get()
  return Math.max(0, q.total - q.used)
}

function consume(n) {
  const q = get()
  const step = n || 1
  if (q.used + step > q.total) return { ok: false, quota: q }
  q.used += step
  storage.set(config.QUOTA_KEY, q)
  return { ok: true, quota: q }
}

function refund(n) {
  const q = get()
  q.used = Math.max(0, q.used - (n || 1))
  storage.set(config.QUOTA_KEY, q)
  return q
}

module.exports = { get, remaining, consume, refund }
