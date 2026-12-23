/**
 * 学习数据云同步（记录级快照 + LWW）。
 *
 * - 上传：把本地错题 / 红色心得 / 收藏集合 / 打卡集合 / 书架 / 书库笔记整理成记录，逐条推送；
 * - 下载：按服务端游标增量拉取，按客户端更新时间做「最后写入优先」合并；
 * - 删除：与上次快照对比，本地消失的记录会作为删除记录上传。
 * - 云同步是会员权益，且需要正式账号；未连接服务端时明确报错，不静默假装成功。
 *
 * 已知取舍：收藏/打卡是整集合 LWW，两台设备同时改可能丢并集；记录级冲突以时间较晚者为准。
 */
const api = require('./api')
const auth = require('./auth')
const storage = require('./storage')
const entitlement = require('./entitlement')

const BASE = {
  cursor: 'zx_sync_cursor_v1',
  snapshot: 'zx_sync_snapshot_v1',
  favMeta: 'zx_sync_fav_meta_v1',
  checkinMeta: 'zx_sync_checkin_meta_v1'
}

const KEYS = {
  mistakes: 'zx_mistakes_v1',
  redNotes: 'zx_red_notes_v1',
  favorites: 'zx_red_favorites_v1',
  checkins: 'zx_red_checkins_v1',
  shelf: 'zx_bookshelf_v1',
  bookNotes: 'zx_book_notes_v1'
}

const MAX_BATCH = 300
const MAX_PULL_PAGES = 5
let syncing = false

function businessError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

function nsKey(base) {
  const session = auth.getSession() || {}
  return `${base}_u${session.userId || 'anon'}`
}

function hashOf(value) {
  const text = JSON.stringify(value || [])
  let hash = 5381
  for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0
  return hash.toString(36)
}

function readMeta(base, currentValue) {
  const meta = storage.get(nsKey(base), null)
  if (meta) return meta
  return { updatedAt: 0, hash: hashOf(currentValue) }
}

/** 集合类资源：只有内容变化时才推一次，并刷新客户端更新时间 */
function collectSet(items, key, base, resource) {
  const current = storage.get(key, [])
  const meta = readMeta(base, current)
  const hash = hashOf(current)
  if (hash === meta.hash) return null
  const updatedAt = Date.now()
  storage.set(nsKey(base), { updatedAt, hash })
  return { resource, id: 'all', payload: items(current), updatedAt }
}

function collect() {
  const now = Date.now()
  const items = []
  const snapshot = storage.get(nsKey(BASE.snapshot), {})
  const mark = (resource, id, updatedAt) => {
    snapshot[resource] = snapshot[resource] || {}
    snapshot[resource][id] = { updatedAt }
  }
  const sweep = (resource, present) => {
    const map = snapshot[resource] || {}
    for (const id of Object.keys(map)) {
      if (present[id]) continue
      items.push({ resource, id, deleted: true, updatedAt: now })
      delete map[id]
    }
  }

  // 错题
  const mistakes = storage.get(KEYS.mistakes, [])
  const mistakeIds = {}
  for (const mistake of mistakes) {
    if (!mistake || !mistake.id) continue
    const updatedAt = mistake.updatedAt || mistake.createdAt || now
    mistakeIds[mistake.id] = true
    items.push({ resource: 'mistake', id: mistake.id, payload: mistake, updatedAt })
    mark('mistake', mistake.id, updatedAt)
  }
  sweep('mistake', mistakeIds)

  // 红色卡片心得
  const notes = storage.get(KEYS.redNotes, {})
  const noteIds = {}
  for (const id of Object.keys(notes)) {
    const note = notes[id] || {}
    const updatedAt = note.updatedAt || now
    noteIds[id] = true
    items.push({ resource: 'card_note', id, payload: { text: note.text || '' }, updatedAt })
    mark('card_note', id, updatedAt)
  }
  sweep('card_note', noteIds)

  // 书库笔记
  const bookNotes = storage.get(KEYS.bookNotes, {})
  const bookNoteIds = {}
  for (const id of Object.keys(bookNotes)) {
    const note = bookNotes[id] || {}
    const updatedAt = note.updatedAt || now
    bookNoteIds[id] = true
    items.push({ resource: 'book_note', id, payload: { text: note.text || '' }, updatedAt })
    mark('book_note', id, updatedAt)
  }
  sweep('book_note', bookNoteIds)

  // 书架
  const shelf = storage.get(KEYS.shelf, {})
  const shelfIds = {}
  for (const id of Object.keys(shelf)) {
    const entry = shelf[id] || {}
    const updatedAt = entry.updatedAt || now
    shelfIds[id] = true
    items.push({ resource: 'bookshelf', id, payload: { status: entry.status || 'wish' }, updatedAt })
    mark('bookshelf', id, updatedAt)
  }
  sweep('bookshelf', shelfIds)

  // 收藏 / 打卡：整集合
  const favorite = collectSet((value) => ({ ids: value }), KEYS.favorites, BASE.favMeta, 'favorite_set')
  if (favorite) items.push(favorite)
  const checkin = collectSet((value) => ({ dates: value }), KEYS.checkins, BASE.checkinMeta, 'checkin_set')
  if (checkin) items.push(checkin)

  storage.set(nsKey(BASE.snapshot), snapshot)

  // 单次最多 300 条：按更新时间取最近的一批，余下留在本地下次再推
  const sorted = items.slice().sort((a, b) => a.updatedAt - b.updatedAt)
  return { items: sorted.slice(-MAX_BATCH), total: sorted.length }
}

function apply(items) {
  let applied = 0
  const snapshot = storage.get(nsKey(BASE.snapshot), {})
  const markApplied = (resource, id, updatedAt) => {
    snapshot[resource] = snapshot[resource] || {}
    if (updatedAt) snapshot[resource][id] = { updatedAt }
    else delete snapshot[resource][id]
  }

  const mistakes = storage.get(KEYS.mistakes, [])
  let mistakesDirty = false
  const redNotes = storage.get(KEYS.redNotes, {})
  let redNotesDirty = false
  const bookNotes = storage.get(KEYS.bookNotes, {})
  let bookNotesDirty = false
  const shelf = storage.get(KEYS.shelf, {})
  let shelfDirty = false

  for (const item of items) {
    if (!item || !item.resource || !item.id) continue
    const updatedAt = Date.parse(item.updatedAt || '') || 0

    if (item.resource === 'mistake') {
      const index = mistakes.findIndex((m) => m && m.id === item.id)
      const localTime = index >= 0 ? mistakes[index].updatedAt || mistakes[index].createdAt || 0 : 0
      if (item.deleted) {
        if (index >= 0) {
          mistakes.splice(index, 1)
          mistakesDirty = true
        }
        markApplied('mistake', item.id, 0)
      } else if (updatedAt > localTime && item.payload) {
        const next = Object.assign({}, item.payload, { id: item.id, updatedAt })
        if (index >= 0) mistakes[index] = next
        else mistakes.push(next)
        mistakesDirty = true
        markApplied('mistake', item.id, updatedAt)
        applied += 1
      }
      continue
    }

    if (item.resource === 'card_note') {
      const current = redNotes[item.id]
      const localTime = current ? current.updatedAt || 0 : 0
      if (item.deleted) {
        if (current) {
          delete redNotes[item.id]
          redNotesDirty = true
        }
        markApplied('card_note', item.id, 0)
      } else if (item.payload && updatedAt > localTime) {
        redNotes[item.id] = { text: item.payload.text || '', updatedAt, synced: true }
        redNotesDirty = true
        markApplied('card_note', item.id, updatedAt)
        applied += 1
      }
      continue
    }

    if (item.resource === 'book_note') {
      const current = bookNotes[item.id]
      const localTime = current ? current.updatedAt || 0 : 0
      if (item.deleted) {
        if (current) {
          delete bookNotes[item.id]
          bookNotesDirty = true
        }
        markApplied('book_note', item.id, 0)
      } else if (item.payload && updatedAt > localTime) {
        bookNotes[item.id] = { text: item.payload.text || '', updatedAt, synced: true }
        bookNotesDirty = true
        markApplied('book_note', item.id, updatedAt)
        applied += 1
      }
      continue
    }

    if (item.resource === 'bookshelf') {
      const current = shelf[item.id]
      const localTime = current ? current.updatedAt || 0 : 0
      if (item.deleted) {
        if (current) {
          delete shelf[item.id]
          shelfDirty = true
        }
        markApplied('bookshelf', item.id, 0)
      } else if (item.payload && updatedAt > localTime) {
        shelf[item.id] = { status: item.payload.status || 'wish', updatedAt }
        shelfDirty = true
        markApplied('bookshelf', item.id, updatedAt)
        applied += 1
      }
      continue
    }

    if (item.resource === 'favorite_set') {
      const meta = readMeta(BASE.favMeta, [])
      if (updatedAt > (meta.updatedAt || 0) && item.payload) {
        const ids = Array.isArray(item.payload.ids) ? item.payload.ids : []
        storage.set(KEYS.favorites, ids)
        storage.set(nsKey(BASE.favMeta), { updatedAt, hash: hashOf(ids) })
        applied += 1
      }
      continue
    }

    if (item.resource === 'checkin_set') {
      const meta = readMeta(BASE.checkinMeta, [])
      if (updatedAt > (meta.updatedAt || 0) && item.payload) {
        const dates = Array.isArray(item.payload.dates) ? item.payload.dates : []
        storage.set(KEYS.checkins, dates)
        storage.set(nsKey(BASE.checkinMeta), { updatedAt, hash: hashOf(dates) })
        applied += 1
      }
    }
  }

  if (mistakesDirty) storage.set(KEYS.mistakes, mistakes)
  if (redNotesDirty) storage.set(KEYS.redNotes, redNotes)
  if (bookNotesDirty) storage.set(KEYS.bookNotes, bookNotes)
  if (shelfDirty) storage.set(KEYS.shelf, shelf)
  storage.set(nsKey(BASE.snapshot), snapshot)
  return applied
}

async function doSync() {
  const collected = collect()
  let pushResult = { accepted: 0, skipped: 0, rejected: 0, total: collected.total }
  if (collected.items.length) {
    const body = await api.post('/api/sync/push', { items: collected.items })
    pushResult = Object.assign(pushResult, (body && body.data) || {})
    pushResult.rejected = ((body && body.data && body.data.rejected) || []).length
  }

  let cursor = storage.get(nsKey(BASE.cursor), '') || ''
  let pulled = 0
  let applied = 0
  for (let page = 0; page < MAX_PULL_PAGES; page += 1) {
    const query = { limit: 500 }
    if (cursor) query.since = cursor
    const body = await api.get('/api/sync/pull', query)
    const data = (body && body.data) || { items: [] }
    pulled += (data.items || []).length
    applied += apply(data.items || [])
    if (data.cursor) cursor = data.cursor
    if (!data.hasMore) break
  }
  if (cursor) storage.set(nsKey(BASE.cursor), cursor)

  return {
    pushed: collected.items.length,
    accepted: pushResult.accepted || 0,
    skipped: pushResult.skipped || 0,
    rejected: pushResult.rejected || 0,
    pulled,
    applied,
    lastSyncAt: new Date().toISOString()
  }
}

/** 触发一次同步；云同步是会员权益，正式账号 + 会员才放行 */
function syncNow() {
  if (syncing) return Promise.reject(businessError('SYNC_BUSY', '正在同步，请稍候'))
  if (!auth.isRemote()) return Promise.reject(businessError('OFFLINE', '请联网并登录后再同步'))
  syncing = true
  return Promise.resolve()
    .then(() => entitlement.getOverview())
    .then((overview) => {
      if (!entitlement.isVip(overview)) {
        throw businessError('MEMBERSHIP_REQUIRED', '云同步是会员权益，开通后可跨设备同步')
      }
      return doSync()
    })
    .finally(() => {
      syncing = false
    })
}

function status() {
  if (!auth.isRemote()) return Promise.reject(businessError('OFFLINE', '未连接服务端'))
  return api.get('/api/sync/state').then((body) => (body && body.data) || { total: 0, counts: {} })
}

/** 本地概览：不联网也能告诉用户「有多少条待同步」 */
function localSummary() {
  const mistakes = storage.get(KEYS.mistakes, [])
  const redNotes = storage.get(KEYS.redNotes, {})
  const shelf = storage.get(KEYS.shelf, {})
  const bookNotes = storage.get(KEYS.bookNotes, {})
  return {
    mistakes: mistakes.length,
    cardNotes: Object.keys(redNotes).length,
    shelf: Object.keys(shelf).length,
    bookNotes: Object.keys(bookNotes).length,
    total: mistakes.length + Object.keys(redNotes).length + Object.keys(shelf).length + Object.keys(bookNotes).length
  }
}

function lastSyncAt() {
  return storage.get(nsKey(BASE.cursor), '')
}

module.exports = { syncNow, status, localSummary, lastSyncAt, collect, apply }
