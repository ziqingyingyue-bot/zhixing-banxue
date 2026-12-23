/**
 * 红色日记：本地内容与学习记录。
 * 现阶段内容来自 mock/redcontent（演示种子）；接入内容库后，这里替换为 /api/cards 系列。
 *
 * 性能：内容快照约 31KB，不在模块加载时解析。改为首次访问才 require，
 * 加载一次后缓存；除非用户在日记/书库链路里真正用到，否则不进入小程序的初始化路径。
 *
 * 免费边界（docs/07 §2）：
 * - 今日卡 + 近 7 天回看；7 天以前为会员权益（锁定态仍可看标题与来源）
 * - 卡片 AI 小问答：游客/免费 3 次/天，会员 30 次/天
 * - 深度解读、模板漫画全部帧、主题全部卡片、学习报告：会员权益
 */
const redMock = require('../mock/red.mock')
const ai = require('./ai')
const config = require('../config')
const storage = require('./storage')
const entitlement = require('./entitlement')
const { lazy } = require('../utils/lazyContent')
const { formatDate, DAY, daysAgo } = require('../utils/format')

/** 卡片内容快照约 31KB：首次访问卡片/主题时才载入 */
function content() {
  return lazy('mock/redcontent', () => require('../mock/redcontent'))
}
function allCards() {
  return content().CARDS
}
function allTopics() {
  return content().TOPICS
}

const KEYS = {
  favorites: 'zx_red_favorites_v1',
  notes: 'zx_red_notes_v1',
  checkins: 'zx_red_checkins_v1',
  reads: 'zx_red_reads_v1',
  aiUsage: 'zx_red_ai_usage_v1'
}

const FREE_DAYS = 7
const AI_FREE_PER_DAY = 3
const AI_VIP_PER_DAY = 30
const NOTE_MAX = 300

function todayStr() {
  return formatDate(Date.now())
}

function diffDays(dateStr) {
  const d = new Date(dateStr + 'T00:00:00')
  if (isNaN(d.getTime())) return 999
  return daysAgo(d.getTime())
}

function listCards() {
  return allCards().slice()
}

function getCard(id) {
  return allCards().find((card) => card.id === id) || null
}

function todayCard() {
  const today = todayStr()
  const cards = allCards()
  return cards.find((card) => card.date === today) || cards[0] || null
}

function cardsByDate(date) {
  return allCards().filter((card) => card.date === date)
}

function sourceText(source) {
  if (!source) return ''
  return [source.title, source.publisher, source.edition].filter(Boolean).join(' · ')
}

function topics() {
  return allTopics().map((topic) => {
    const cards = topic.cardIds.map(getCard).filter(Boolean)
    return Object.assign({}, topic, {
      count: cards.length,
      preview: cards.slice(0, 3),
      extraCount: Math.max(0, cards.length - 3)
    })
  })
}

function getTopic(id) {
  const topic = allTopics().find((item) => item.id === id)
  if (!topic) return null
  return Object.assign({}, topic, {
    cards: topic.cardIds.map(getCard).filter(Boolean)
  })
}

/** 今日与近 7 天（含今天）免费；更早需要会员 */
function canAccess(card, vip) {
  if (!card) return false
  if (vip) return true
  return diffDays(card.date) < FREE_DAYS
}

function freeWindowStart() {
  return formatDate(Date.now() - (FREE_DAYS - 1) * DAY)
}

// ── 收藏 ────────────────────────────────────────────────────
function favoriteIds() {
  const list = storage.get(KEYS.favorites, [])
  return Array.isArray(list) ? list : []
}

function isFavorite(id) {
  return favoriteIds().indexOf(id) >= 0
}

function toggleFavorite(id) {
  const list = favoriteIds()
  const index = list.indexOf(id)
  if (index >= 0) list.splice(index, 1)
  else list.unshift(id)
  storage.set(KEYS.favorites, list)
  return index < 0
}

function favoriteCards() {
  return favoriteIds().map(getCard).filter(Boolean)
}

// ── 心得（本地） ────────────────────────────────────────────
function allNotes() {
  const map = storage.get(KEYS.notes, {})
  return map && typeof map === 'object' ? map : {}
}

function getNote(id) {
  const item = allNotes()[id]
  return item && typeof item.text === 'string' ? item : null
}

function saveNote(id, text) {
  const value = String(text || '').slice(0, NOTE_MAX)
  if (!value.trim()) {
    removeNote(id)
    return null
  }
  const map = allNotes()
  const prev = map[id] || {}
  map[id] = { text: value, updatedAt: Date.now(), synced: !!prev.synced }
  storage.set(KEYS.notes, map)
  return map[id]
}

function markNoteSynced(id) {
  const map = allNotes()
  if (!map[id]) return
  map[id].synced = true
  storage.set(KEYS.notes, map)
}

function removeNote(id) {
  const map = allNotes()
  if (map[id]) {
    delete map[id]
    storage.set(KEYS.notes, map)
  }
}

function noteList() {
  const map = allNotes()
  return Object.keys(map)
    .map((cardId) => {
      const card = getCard(cardId)
      if (!card) return null
      return {
        cardId,
        card,
        text: map[cardId].text,
        updatedAt: map[cardId].updatedAt,
        synced: !!map[cardId].synced
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

// ── 打卡（本地，幂等） ──────────────────────────────────────
function checkinDates() {
  const list = storage.get(KEYS.checkins, [])
  return Array.isArray(list) ? list.slice().sort() : []
}

function hasChecked(date) {
  return checkinDates().indexOf(date || todayStr()) >= 0
}

function checkIn() {
  const today = todayStr()
  const list = checkinDates()
  if (list.indexOf(today) >= 0) {
    return { ok: true, repeated: true, streak: streak(), total: list.length }
  }
  list.push(today)
  list.sort()
  storage.set(KEYS.checkins, list)
  return { ok: true, repeated: false, streak: streak(), total: list.length }
}

function streak() {
  const set = checkinDates()
  if (!set.length) return 0
  const today = todayStr()
  let cursor = set.indexOf(today) >= 0 ? today : null
  if (!cursor) {
    const yesterday = formatDate(Date.now() - DAY)
    if (set.indexOf(yesterday) < 0) return 0
    cursor = yesterday
  }
  let count = 0
  let ts = new Date(cursor + 'T00:00:00').getTime()
  while (set.indexOf(formatDate(ts)) >= 0) {
    count += 1
    ts -= DAY
  }
  return count
}

// ── 阅读记录（用于学习报告） ────────────────────────────────
function readIds() {
  const list = storage.get(KEYS.reads, [])
  return Array.isArray(list) ? list : []
}

function markRead(id) {
  const list = readIds()
  if (list.indexOf(id) >= 0) return
  list.push(id)
  storage.set(KEYS.reads, list.slice(-200))
}

// ── AI 小问答次数（本地演示；真实环境由服务端扣减） ────────
function readAiUsage() {
  const data = storage.get(KEYS.aiUsage, null)
  if (!data || data.date !== todayStr()) return { date: todayStr(), card: 0 }
  return data
}

function cardAiUsage(vip) {
  const usage = readAiUsage()
  const limit = vip ? AI_VIP_PER_DAY : AI_FREE_PER_DAY
  return { used: usage.card, limit, remaining: Math.max(0, limit - usage.card) }
}

function consumeCardAi(vip) {
  const usage = readAiUsage()
  const limit = vip ? AI_VIP_PER_DAY : AI_FREE_PER_DAY
  if (usage.card >= limit) return { ok: false, remaining: 0, limit }
  usage.card += 1
  storage.set(KEYS.aiUsage, usage)
  return { ok: true, remaining: limit - usage.card, limit }
}

// ── 会员状态 ────────────────────────────────────────────────
function isVip() {
  if (config.DEMO_VIP) return Promise.resolve(true)
  return entitlement
    .getOverview()
    .then((overview) => entitlement.isVip(overview))
    .catch(() => false)
}

// ── 统计与报告 ──────────────────────────────────────────────
function stats() {
  const favorites = favoriteCards().length
  const notes = noteList().length
  const checkins = checkinDates().length
  return {
    favorites,
    notes,
    checkins,
    streak: streak(),
    cardsRead: readIds().length
  }
}

function report() {
  const data = stats()
  const input = Object.assign({}, data, { cards: data.cardsRead })
  return Object.assign({}, data, {
    copy: redMock.reportCopy(input),
    updatedAt: Date.now()
  })
}

// ── AI 问答与深度解读 ──────────────────────────────────────
function askCard(card, question, handlers) {
  if (config.AI_MOCK) return redMock.answerCard(card, question, handlers)
  return ai.ask({
    scenario: 'card',
    cardId: card.id,
    question,
    onFrame: handlers.onFrame,
    onDone: handlers.onDone,
    onError: handlers.onError
  })
}

function deepInterpret(card, handlers) {
  if (config.AI_MOCK) return redMock.deepInterpret(card, handlers)
  return ai.ask({
    scenario: 'card_deep',
    cardId: card.id,
    question: '请按资料对这张卡片做深度解读',
    onFrame: handlers.onFrame,
    onDone: handlers.onDone,
    onError: handlers.onError
  })
}

module.exports = {
  FREE_DAYS,
  NOTE_MAX,
  AI_FREE_PER_DAY,
  AI_VIP_PER_DAY,
  STARTER_QUESTIONS: redMock.STARTER_QUESTIONS,
  listCards,
  getCard,
  todayCard,
  cardsByDate,
  sourceText,
  topics,
  getTopic,
  canAccess,
  freeWindowStart,
  favoriteIds,
  isFavorite,
  toggleFavorite,
  favoriteCards,
  getNote,
  saveNote,
  markNoteSynced,
  removeNote,
  noteList,
  checkinDates,
  hasChecked,
  checkIn,
  streak,
  markRead,
  cardAiUsage,
  consumeCardAi,
  isVip,
  stats,
  report,
  askCard,
  deepInterpret
}
