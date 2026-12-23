/**
 * 轻量告警：去重后写日志，可选推送到 webhook（企业微信/飞书/Slack 机器人）。
 * 不做重试队列：告警本身失败只打日志，绝不能影响业务链路。
 */
const config = require('../config')

let sink = null
let minIntervalMs = config.alerts.minIntervalMs
let webhookUrl = config.alerts.webhookUrl
const lastAt = new Map()
const history = []
const MAX_HISTORY = 50

async function postWebhook(entry) {
  if (!webhookUrl || typeof fetch !== 'function') return
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 3000)
  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: `[行知伴学] ${entry.key}: ${entry.message}`, ...entry }),
      signal: controller.signal
    })
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[alert] webhook failed:', err.message)
  } finally {
    clearTimeout(timer)
  }
}

async function raise(key, message, detail = {}) {
  const now = Date.now()
  const previous = lastAt.get(key) || 0
  if (now - previous < minIntervalMs) return { suppressed: true, key }
  lastAt.set(key, now)

  const entry = { key, message, detail, at: new Date(now).toISOString() }
  history.push(entry)
  if (history.length > MAX_HISTORY) history.shift()
  // eslint-disable-next-line no-console
  console.error('[alert]', key, message, JSON.stringify(detail))
  try {
    if (sink) await sink(entry)
    else await postWebhook(entry)
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[alert] sink failed:', err.message)
  }
  return { suppressed: false, entry }
}

function setSink(fn) {
  sink = typeof fn === 'function' ? fn : null
}
function setWebhook(url) {
  webhookUrl = url || ''
}
function setMinInterval(ms) {
  minIntervalMs = Math.max(0, Number(ms) || 0)
}
function recent(limit = 20) {
  return history.slice(-limit)
}
function reset() {
  lastAt.clear()
  history.length = 0
  sink = null
}

module.exports = { raise, setSink, setWebhook, setMinInterval, recent, reset }
