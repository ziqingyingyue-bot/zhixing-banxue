/**
 * 日期与文案格式化。
 * 存储统一用毫秒时间戳，展示层再格式化，避免不同时区的歧义。
 */
const DAY = 24 * 60 * 60 * 1000

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

function toDate(ts) {
  return ts instanceof Date ? ts : new Date(ts)
}

function startOfDay(ts) {
  const d = toDate(ts)
  d.setHours(0, 0, 0, 0)
  return d
}

/** 2026-03-08 */
function formatDate(ts) {
  const d = toDate(ts)
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

/** 3月8日 */
function shortDate(ts) {
  const d = toDate(ts)
  return d.getMonth() + 1 + '月' + d.getDate() + '日'
}

/** 00:00 格式的时间 */
function clock(ts) {
  const d = toDate(ts)
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}

/** 今天 / 昨天 / 3 天前 / 3月8日 */
function relativeDay(ts) {
  const diff = daysAgo(ts)
  if (diff === 0) return '今天'
  if (diff === 1) return '昨天'
  if (diff > 1 && diff < 7) return diff + ' 天前'
  return shortDate(ts)
}

/** 距今天的天数差：正数表示过去，0 表示今天 */
function daysAgo(ts) {
  return Math.round((startOfDay(Date.now()) - startOfDay(ts)) / DAY)
}

/** 周几，例如「周一」 */
function weekday(ts) {
  const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  return names[toDate(ts).getDay()]
}

module.exports = {
  DAY,
  pad,
  formatDate,
  shortDate,
  clock,
  relativeDay,
  daysAgo,
  weekday
}
