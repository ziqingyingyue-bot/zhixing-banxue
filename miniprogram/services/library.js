/**
 * 红色书库：内容与本地书架/笔记。
 *
 * 免费边界（docs/07 §2）：
 * - 浏览、分类、书单、书籍详情（元数据/目录/摘录/来源）：免费
 * - AI 导读问答：免费 5 次/天，会员 50 次/天
 * - 脉络梳理、阅读路径解锁、书库报告、笔记云同步：会员权益
 * - 没有全文、下载、音频；摘录 ≤300 字。
 *
 * 性能：书目快照约 24KB，不在模块加载时解析；首次访问书目相关接口时才 require 并缓存。
 */
const libMock = require('../mock/library.mock')
const ai = require('./ai')
const config = require('../config')
const storage = require('./storage')
const entitlement = require('./entitlement')
const { lazy } = require('../utils/lazyContent')

/** 书目快照约 24KB：首次访问书目/书单时才载入 */
function content() {
  return lazy('mock/books', () => require('../mock/books'))
}
function allBooks() {
  return content().BOOKS
}
function allBooklists() {
  return content().BOOKLISTS
}

const KEYS = {
  shelf: 'zx_bookshelf_v1',
  notes: 'zx_book_notes_v1',
  guide: 'zx_book_guide_usage_v1',
  thread: 'zx_book_thread_usage_v1'
}

const FREE_GUIDE_PER_DAY = 5
const VIP_GUIDE_PER_DAY = 50
const VIP_THREAD_PER_DAY = 3
const NOTE_MAX = 300
const EXCERPT_MAX = 300
const SHELF_STATUS = ['wish', 'reading', 'done']

function todayStr() {
  const d = new Date(Date.now() + 8 * 3600 * 1000)
  return d.toISOString().slice(0, 10)
}

function categories() {
  return content().CATEGORIES.slice()
}

function listBooks(category) {
  if (!category || category === '全部') return allBooks().slice()
  return allBooks().filter((book) => book.category === category)
}

function getBook(id) {
  return allBooks().find((book) => book.id === id) || null
}

function getBooklist(id) {
  const list = allBooklists().find((item) => item.id === id)
  if (!list) return null
  return Object.assign({}, list, {
    books: list.items
      .map((item) => {
        const book = getBook(item.bookId)
        return book ? Object.assign({}, book, { why: item.why }) : null
      })
      .filter(Boolean)
  })
}

/** 摘录的来源卡：书名 + 版本 + 章节 + 核验 */
function excerptSource(book, excerpt) {
  const src = book.source || {}
  return {
    type: 'book',
    title: '《' + book.title + '》',
    author: book.author,
    publisher: book.publisher,
    edition: book.year + ' 年版',
    chapter: excerpt.chapterRef || '',
    note: (src.note || '要点转述') + (excerpt.content.length > EXCERPT_MAX ? '（已截断）' : ''),
    verifiedBy: src.verifiedBy || '',
    verifiedAt: src.verifiedAt || ''
  }
}

function decorate(book) {
  if (!book) return null
  const entry = shelfEntry(book.id)
  return Object.assign({}, book, {
    tocCount: (book.toc || []).length,
    excerptCount: (book.excerpts || []).length,
    shelfStatus: entry ? entry.status : '',
    shelfStatusText: entry ? statusText(entry.status) : ''
  })
}

// ── 书架 ──────────────────────────────────────────────────
function readShelf() {
  const data = storage.get(KEYS.shelf, {})
  return data && typeof data === 'object' ? data : {}
}

function shelfEntry(bookId) {
  return readShelf()[bookId] || null
}

function setShelf(bookId, status) {
  const next = SHELF_STATUS.includes(status) ? status : 'reading'
  const shelf = readShelf()
  shelf[bookId] = { status: next, updatedAt: Date.now() }
  storage.set(KEYS.shelf, shelf)
  return shelf[bookId]
}

function removeShelf(bookId) {
  const shelf = readShelf()
  delete shelf[bookId]
  storage.set(KEYS.shelf, shelf)
}

function statusText(status) {
  if (status === 'done') return '已读完'
  if (status === 'wish') return '想读'
  return '在读'
}

function shelfList() {
  const shelf = readShelf()
  return Object.keys(shelf)
    .map((id) => {
      const book = getBook(id)
      if (!book) return null
      return Object.assign({}, book, {
        status: shelf[id].status,
        statusText: statusText(shelf[id].status),
        updatedAt: shelf[id].updatedAt
      })
    })
    .filter(Boolean)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

// ── 笔记 ──────────────────────────────────────────────────
function readNotes() {
  const data = storage.get(KEYS.notes, {})
  return data && typeof data === 'object' ? data : {}
}

function getNote(bookId) {
  const note = readNotes()[bookId]
  return note ? note.text : ''
}

function saveNote(bookId, text) {
  const clean = String(text || '').trim().slice(0, NOTE_MAX)
  if (!clean) {
    removeNote(bookId)
    return null
  }
  const notes = readNotes()
  notes[bookId] = { text: clean, updatedAt: Date.now(), synced: false }
  storage.set(KEYS.notes, notes)
  return notes[bookId]
}

function removeNote(bookId) {
  const notes = readNotes()
  delete notes[bookId]
  storage.set(KEYS.notes, notes)
}

function noteList() {
  const notes = readNotes()
  return Object.keys(notes)
    .map((id) => {
      const book = getBook(id)
      if (!book) return null
      const note = notes[id]
      return {
        bookId: id,
        title: book.title,
        author: book.author,
        text: note.text,
        excerpt: note.text.length > 60 ? note.text.slice(0, 60) + '…' : note.text,
        updatedAt: note.updatedAt
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

// ── AI 次数（本地演示；真实环境由服务端扣减） ──────────────
function readUsage(key) {
  const data = storage.get(key, null)
  if (!data || data.date !== todayStr()) return { date: todayStr(), count: 0 }
  return data
}

function guideUsage(vip) {
  const usage = readUsage(KEYS.guide)
  const limit = vip ? VIP_GUIDE_PER_DAY : FREE_GUIDE_PER_DAY
  return { used: usage.count, limit, remaining: Math.max(0, limit - usage.count) }
}

function consumeGuide(vip) {
  const usage = readUsage(KEYS.guide)
  const limit = vip ? VIP_GUIDE_PER_DAY : FREE_GUIDE_PER_DAY
  if (usage.count >= limit) return { ok: false, limit, remaining: 0 }
  usage.count += 1
  storage.set(KEYS.guide, usage)
  return { ok: true, limit, remaining: limit - usage.count }
}

function threadUsage(vip) {
  const usage = readUsage(KEYS.thread)
  const limit = vip ? VIP_THREAD_PER_DAY : 0
  return { used: usage.count, limit, remaining: Math.max(0, limit - usage.count) }
}

function consumeThread(vip) {
  const limit = vip ? VIP_THREAD_PER_DAY : 0
  if (!limit) return { ok: false, limit: 0, remaining: 0 }
  const usage = readUsage(KEYS.thread)
  if (usage.count >= limit) return { ok: false, limit, remaining: 0 }
  usage.count += 1
  storage.set(KEYS.thread, usage)
  return { ok: true, limit, remaining: limit - usage.count }
}

// ── 会员与统计 ────────────────────────────────────────────
function isVip() {
  if (config.DEMO_VIP) return Promise.resolve(true)
  return entitlement
    .getOverview()
    .then((overview) => entitlement.isVip(overview))
    .catch(() => false)
}

function stats() {
  const shelf = shelfList()
  return {
    books: shelf.length,
    done: shelf.filter((item) => item.status === 'done').length,
    reading: shelf.filter((item) => item.status === 'reading').length,
    wish: shelf.filter((item) => item.status === 'wish').length,
    notes: noteList().length
  }
}

function report() {
  const data = stats()
  return Object.assign({}, data, {
    copy: libMock.reportCopy(data),
    updatedAt: Date.now()
  })
}

// ── 导读与脉络梳理 ────────────────────────────────────────
function askBook(book, question, handlers) {
  if (config.AI_MOCK) return libMock.answerBook(book, question, handlers)
  return ai.ask({
    scenario: 'book',
    bookId: book.id,
    question,
    onFrame: handlers.onFrame,
    onDone: handlers.onDone,
    onError: handlers.onError
  })
}

function threadBook(book, handlers) {
  if (config.AI_MOCK) return libMock.threadBook(book, handlers)
  return ai.ask({
    scenario: 'book_thread',
    bookId: book.id,
    question: '请依据目录与摘录梳理这本书的脉络',
    onFrame: handlers.onFrame,
    onDone: handlers.onDone,
    onError: handlers.onError
  })
}

module.exports = {
  FREE_GUIDE_PER_DAY,
  VIP_GUIDE_PER_DAY,
  VIP_THREAD_PER_DAY,
  NOTE_MAX,
  EXCERPT_MAX,
  SHELF_STATUS,
  STARTER_QUESTIONS: libMock.STARTER_QUESTIONS,
  categories,
  listBooks,
  getBook,
  getBooklist,
  booklists: () => allBooklists().slice(),
  excerptSource,
  decorate,
  shelfEntry,
  shelfList,
  setShelf,
  removeShelf,
  statusText,
  getNote,
  saveNote,
  removeNote,
  noteList,
  guideUsage,
  consumeGuide,
  threadUsage,
  consumeThread,
  isVip,
  stats,
  report,
  askBook,
  threadBook
}
