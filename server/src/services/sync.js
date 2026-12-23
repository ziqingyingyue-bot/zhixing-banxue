/**
 * 学习数据云同步（记录级快照 + LWW）。
 *
 * 设计取舍：不直接写领域表。客户端本地数据与内容库 id（如 rc_01）尚未与服务端领域表
 * 完全对齐，先把「记录快照」同步起来，等内容/错题后台接通后再落领域表。
 * 代价：集合类资源（收藏/打卡）是整集合 LWW，多端同时改可能丢并集，已在文档说明。
 */
const db = require('../db')
const { RESOURCES, MAX_ITEMS, normalizeItem, shouldApply, nextCursor, parseTime } = require('../lib/sync')
const { AppError } = require('../lib/errors')

function iso(value) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function parsePayload(value) {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') {
    try {
      return JSON.parse(value)
    } catch (_) {
      return null
    }
  }
  return value
}

/** 同步状态：各资源条数 + 最近一次服务端更新时间（客户端只用于展示） */
async function state(openid) {
  const rows = await db.query(
    `SELECT resource, COUNT(*) AS total, MAX(server_updated_at) AS last_update
       FROM user_sync_items
      WHERE openid = ?
      GROUP BY resource`,
    [openid]
  )
  const counts = {}
  let last = null
  for (const row of rows) {
    counts[row.resource] = Number(row.total)
    const value = iso(row.last_update)
    if (value && (!last || value > last)) last = value
  }
  return {
    resources: RESOURCES,
    counts,
    total: Object.keys(counts).reduce((sum, key) => sum + counts[key], 0),
    lastSyncAt: last
  }
}

/** 增量拉取：since 为上次返回的 cursor（服务端时间），按 server_updated_at 升序 */
async function pull(openid, options = {}) {
  const limit = Math.min(Math.max(Number(options.limit) || 300, 1), 1000)
  const since = options.since ? new Date(options.since) : new Date(0)
  if (Number.isNaN(since.getTime())) throw new AppError('SYNC_INVALID', '同步游标不合法', 400)

  const rows = await db.query(
    `SELECT resource, record_id, payload, deleted, client_updated_at, server_updated_at
       FROM user_sync_items
      WHERE openid = ? AND server_updated_at > ?
      ORDER BY server_updated_at ASC, id ASC
      LIMIT ?`,
    [openid, since, limit]
  )

  const items = rows.map((row) => ({
    resource: row.resource,
    id: row.record_id,
    payload: parsePayload(row.payload),
    deleted: !!row.deleted,
    updatedAt: iso(row.client_updated_at),
    serverUpdatedAt: iso(row.server_updated_at)
  }))

  return {
    items,
    cursor: nextCursor(items, since.toISOString()) || since.toISOString(),
    hasMore: rows.length >= limit,
    serverTime: new Date().toISOString()
  }
}

/** 推送：逐条 LWW，返回 accepted/skipped/rejected；非法条目不影响整批 */
async function push(openid, rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new AppError('SYNC_INVALID', '同步数据不能为空', 400)
  }
  if (rawItems.length > MAX_ITEMS) {
    throw new AppError('SYNC_INVALID', `一次最多同步 ${MAX_ITEMS} 条`, 400)
  }

  const acceptedItems = []
  const rejected = []
  rawItems.forEach((raw, index) => {
    const result = normalizeItem(raw)
    if (result.ok) acceptedItems.push({ index, item: result.item })
    else rejected.push({ index, reason: result.reason })
  })

  let accepted = 0
  let skipped = 0

  if (acceptedItems.length) {
    await db.tx(async (conn) => {
      for (const entry of acceptedItems) {
        const item = entry.item
        const [rows] = await conn.execute(
          `SELECT id, client_updated_at FROM user_sync_items
            WHERE openid = ? AND resource = ? AND record_id = ?
            FOR UPDATE`,
          [openid, item.resource, item.id]
        )
        const existing = rows[0]

        if (existing && !shouldApply(item.clientUpdatedAt, existing.client_updated_at)) {
          skipped += 1
          continue
        }

        if (existing) {
          await conn.execute(
            `UPDATE user_sync_items
                SET payload = ?, deleted = ?, client_updated_at = ?, server_updated_at = CURRENT_TIMESTAMP(3)
              WHERE id = ?`,
            [item.payload === null ? null : JSON.stringify(item.payload), item.deleted, item.clientUpdatedAt, existing.id]
          )
        } else {
          await conn.execute(
            `INSERT INTO user_sync_items (openid, resource, record_id, payload, deleted, client_updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              openid,
              item.resource,
              item.id,
              item.payload === null ? null : JSON.stringify(item.payload),
              item.deleted,
              item.clientUpdatedAt
            ]
          )
        }
        accepted += 1
      }
    })
  }

  return {
    accepted,
    skipped,
    rejected,
    serverTime: new Date().toISOString()
  }
}

/** 只用于服务端校验外部传入时间（导出给测试） */
function toTime(value) {
  return parseTime(value)
}

module.exports = { state, pull, push, toTime }
