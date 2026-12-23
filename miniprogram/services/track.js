/**
 * 轻量埋点：只写本机环形缓冲（最多 200 条），不联网、不含题目正文与手机号。
 * 用途：比赛演示后排查「哪个环节失败」，不代表正式分析平台。
 */
const storage = require('./storage')

const KEY = 'zx_track_v1'
const MAX = 200

function track(event, meta) {
  if (!event) return
  try {
    const list = storage.get(KEY, [])
    const rows = Array.isArray(list) ? list : []
    rows.push({ e: String(event), at: Date.now(), m: meta || null })
    if (rows.length > MAX) rows.splice(0, rows.length - MAX)
    storage.set(KEY, rows)
  } catch (err) {
    // 埋点失败不影响主流程
  }
}

function list() {
  const rows = storage.get(KEY, [])
  return Array.isArray(rows) ? rows : []
}

function clear() {
  storage.remove(KEY)
}

module.exports = { track, list, clear }
