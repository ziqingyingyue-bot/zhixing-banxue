/**
 * 云同步的纯规则（可单测，不依赖数据库）：
 * - 资源白名单与单条 payload 上限；
 * - 客户端时间解析与「不能来自未来」校验；
 * - LWW 比较：客户端更新时间严格更新才覆盖。
 */
const RESOURCES = ['mistake', 'card_note', 'favorite_set', 'checkin_set', 'bookshelf', 'book_note']

const MAX_ITEMS = 300
const MAX_PAYLOAD_BYTES = 16 * 1024
const MAX_FUTURE_MS = 5 * 60 * 1000
const MIN_TIMESTAMP = Date.UTC(2020, 0, 1)
const ID_RE = /^[A-Za-z0-9_:.@-]{1,64}$/

function isResource(value) {
  return RESOURCES.indexOf(value) !== -1
}

/** 接受毫秒数、ISO 字符串或 Date，返回毫秒；非法返回 null */
function parseTime(value) {
  if (value instanceof Date) {
    const ms = value.getTime()
    return Number.isFinite(ms) ? ms : null
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value)
    return Number.isFinite(ms) ? ms : null
  }
  return null
}

function payloadBytes(payload) {
  try {
    return Buffer.byteLength(JSON.stringify(payload === undefined ? null : payload), 'utf8')
  } catch (_) {
    return Infinity
  }
}

/**
 * 归一化一条同步记录。
 * @returns {{ok:true,item:{resource,id,payload,deleted,clientUpdatedAt:Date}}|{ok:false,reason:string}}
 */
function normalizeItem(raw, now = Date.now(), options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'INVALID_ITEM' }
  if (!isResource(raw.resource)) return { ok: false, reason: 'INVALID_RESOURCE' }

  const id = raw.id === undefined || raw.id === null ? '' : String(raw.id)
  if (!ID_RE.test(id)) return { ok: false, reason: 'INVALID_ID' }

  const ms = parseTime(raw.updatedAt)
  if (ms === null) return { ok: false, reason: 'INVALID_TIME' }
  if (ms < MIN_TIMESTAMP) return { ok: false, reason: 'TIME_TOO_OLD' }
  if (ms > now + MAX_FUTURE_MS) return { ok: false, reason: 'TIME_IN_FUTURE' }

  const deleted = raw.deleted === true || raw.deleted === 1
  const payload = deleted ? null : raw.payload
  if (!deleted && (payload === null || typeof payload !== 'object' || Array.isArray(payload))) {
    return { ok: false, reason: 'INVALID_PAYLOAD' }
  }

  const maxBytes = options.maxPayloadBytes || MAX_PAYLOAD_BYTES
  if (payloadBytes(payload) > maxBytes) return { ok: false, reason: 'PAYLOAD_TOO_LARGE' }

  return {
    ok: true,
    item: {
      resource: raw.resource,
      id,
      payload,
      deleted: deleted ? 1 : 0,
      clientUpdatedAt: new Date(ms)
    }
  }
}

/** 服务端已有记录 vs 客户端新记录：只有严格更新才覆盖，时间相同保留服务端 */
function shouldApply(incomingTime, existingTime) {
  const incoming = parseTime(incomingTime)
  if (incoming === null) return false
  if (existingTime === null || existingTime === undefined) return true
  const existing = parseTime(existingTime)
  if (existing === null) return true
  return incoming > existing
}

/** 从一批服务端记录里取最大 server_updated_at 作为下次拉取游标 */
function nextCursor(rows, fallback) {
  let max = parseTime(fallback)
  for (const row of rows || []) {
    const value = parseTime(row.serverUpdatedAt || row.server_updated_at)
    if (value !== null && (max === null || value > max)) max = value
  }
  return max === null ? null : new Date(max).toISOString()
}

module.exports = {
  RESOURCES,
  MAX_ITEMS,
  MAX_PAYLOAD_BYTES,
  MAX_FUTURE_MS,
  MIN_TIMESTAMP,
  isResource,
  parseTime,
  normalizeItem,
  shouldApply,
  nextCursor
}
