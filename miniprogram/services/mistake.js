/**
 * 错题本数据服务（本地优先）。
 *
 * 数据边界：
 * - 只接收文字题目；没有图片、题目识别或题目集合相关字段；
 * - 解析（analysis）由服务端 AI 生成，本地 mock 只做演示与兜底；
 * - 页面不直接读写缓存，统一走本模块。
 *
 * 解析链路：MOCK=false 时 analyze() 调 POST /api/mistakes/analyze，
 * 服务端负责 Prompt 注入、四段格式解析、额度与内容安全；CRUD 仍本地优先。
 */
const config = require('../config')
const storage = require('./storage')
const api = require('./api')
const uid = require('../utils/id').uid
const { lazy } = require('../utils/lazyContent')
const format = require('../utils/format')

/** 错题演示数据与解析模板约 13KB，首次写种子/降级时才载入 */
function mock() {
  return lazy('mock/mistakes', () => require('../mock/mistakes'))
}

const KEY = 'zx_mistakes_v1'
const SEED_KEY = 'zx_mistakes_seeded_v1'
const DRAFT_KEY = 'zx_mistake_draft_v1'
const DAY = format.DAY

const SUBJECTS = [
  { value: 'math', label: '数学' },
  { value: 'physics', label: '物理' },
  { value: 'chemistry', label: '化学' },
  { value: 'english', label: '英语' },
  { value: 'chinese', label: '语文' },
  { value: 'other', label: '其他' }
]

const ERROR_TYPES = ['概念不清', '计算失误', '审题偏差', '方法没想到', '其他']

const STATUS_TEXT = {
  analyzing: '解析中',
  failed: '解析失败',
  todo: '待复习',
  reviewing: '复习中',
  mastered: '已掌握'
}

function subjectLabel(value) {
  for (let i = 0; i < SUBJECTS.length; i++) {
    if (SUBJECTS[i].value === value) return SUBJECTS[i].label
  }
  return '其他'
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function readAll() {
  const value = storage.get(KEY, null)
  return Array.isArray(value) ? value : []
}

function writeAll(list) {
  storage.set(KEY, list)
}

function readRaw(id) {
  const list = readAll()
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i]
  }
  return null
}

/** 首次进入错题本时写入 3-5 条演示数据，保证空账号也能看到完整闭环 */
function ensureSeed() {
  if (storage.get(SEED_KEY, false)) return
  storage.set(SEED_KEY, true)
  if (readAll().length === 0) writeAll(mock().seedMistakes())
}

/** 由 mastery 推导展示状态；不把「解析中」算进待复习 */
function deriveStatus(mistake) {
  if (mistake.status === 'analyzing') return 'analyzing'
  if (mistake.status === 'failed') return 'failed'
  if ((mistake.mastery || 0) >= 0.8) return 'mastered'
  if ((mistake.reps || 0) > 0) return 'reviewing'
  return 'todo'
}

function decorate(mistake) {
  const statusKey = deriveStatus(mistake)
  return Object.assign({}, mistake, {
    subjectLabel: mistake.subjectLabel || subjectLabel(mistake.subject),
    statusKey,
    statusText: STATUS_TEXT[statusKey],
    dateText: format.relativeDay(mistake.createdAt),
    masteryText: Math.round((mistake.mastery || 0) * 100) + '%',
    due: statusKey !== 'mastered' && statusKey !== 'analyzing' && (mistake.nextReviewAt || 0) <= Date.now()
  })
}

/**
 * 统计：错题总数 / 待复习 / 已掌握 / 今日到期。
 * 原来对全表做了 4 次 filter，这里合并成一次遍历（错题多时 onShow 会明显更快）。
 */
function stats() {
  ensureSeed()
  const all = readAll()
  const now = Date.now()
  let done = 0
  let mastered = 0
  let due = 0
  let analyzing = 0
  for (let i = 0; i < all.length; i++) {
    const m = all[i]
    if (m.status === 'analyzing') {
      analyzing += 1
      continue
    }
    if (m.status !== 'done') continue
    done += 1
    const mastery = m.mastery || 0
    if (mastery >= 0.8) mastered += 1
    else if ((m.nextReviewAt || 0) <= now) due += 1
  }
  return {
    total: all.length,
    todo: done - mastered,
    mastered,
    due,
    analyzing
  }
}

/** filter: all | todo | mastered */
function list(filter) {
  ensureSeed()
  let items = readAll().map(decorate)
  if (filter === 'todo') {
    items = items.filter(function (m) {
      return m.statusKey !== 'mastered' && m.statusKey !== 'analyzing'
    })
  } else if (filter === 'mastered') {
    items = items.filter(function (m) { return m.statusKey === 'mastered' })
  }
  return items.sort(function (a, b) { return b.createdAt - a.createdAt })
}

function get(id) {
  const raw = readRaw(id)
  return raw ? decorate(raw) : null
}

function create(payload) {
  const now = Date.now()
  const mistake = {
    id: 'm_' + now.toString(36) + Math.random().toString(36).slice(2, 6),
    subject: payload.subject || 'other',
    subjectLabel: subjectLabel(payload.subject || 'other'),
    stem: (payload.stem || '').trim(),
    userAnswer: (payload.userAnswer || '').trim(),
    errorType: payload.errorType || '其他',
    errorNote: (payload.errorNote || '').trim(),
    source: payload.source === 'paste' ? 'paste' : 'manual',
    mastery: 0.2,
    status: 'analyzing',
    analysis: null,
    createdAt: now,
    reps: 0,
    interval: 1,
    nextReviewAt: now,
    lastReviewAt: null
  }
  const list = readAll()
  list.unshift(mistake)
  writeAll(list)
  return decorate(mistake)
}

function update(id, patch) {
  let next = null
  const list = readAll().map(function (item) {
    if (item.id !== id) return item
    next = Object.assign({}, item, patch)
    return next
  })
  if (!next) return null
  writeAll(list)
  return next
}

function remove(id) {
  writeAll(readAll().filter(function (item) { return item.id !== id }))
}

/**
 * 生成解析。
 * - MOCK：650ms 后返回本地模板，模拟 AI 生成（保持离线可演示）；
 * - 真实：调用服务端 /api/mistakes/analyze，由 BFF 注入 mistake 场景 Prompt 并做额度/审核，
 *   返回结构化四段。模型输出不符合格式时服务端返回 generated=false，这里回落三步自检并标记来源。
 */
function analyze(id) {
  const raw = readRaw(id)
  if (!raw) return Promise.reject(new Error('错题不存在或已被删除'))

  function apply(analysis, status, source) {
    const next = update(id, {
      analysis,
      status,
      analysisSource: source || '',
      mastery: Math.max(raw.mastery || 0, 0.25)
    })
    return next ? decorate(next) : null
  }

  if (config.AI_MOCK) {
    return new Promise(function (resolve) {
      setTimeout(function () {
        resolve(apply(mock().analysisFor(raw), 'done', 'mock'))
      }, 650)
    })
  }

  return api
    .post('/api/mistakes/analyze', {
      stem: raw.stem,
      subject: raw.subject,
      errorType: raw.errorType,
      userAnswer: raw.userAnswer,
      request_id: uid('an_')
    })
    .then(function (body) {
      const data = (body && body.data) || {}
      if (data.generated && data.analysis) {
        return apply(data.analysis, 'done', data.source || 'ai')
      }
      // 服务端判定模型没按四段格式作答：不扣额度，前端用自检兜底并标明非 AI 生成
      return apply(mock().fallbackAnalysis(raw.errorType), 'failed', 'fallback')
    })
    .catch(function () {
      return apply(mock().fallbackAnalysis(raw.errorType), 'failed', 'fallback')
    })
}

/** 用户自评掌握度：0 还没懂 / 1 有点懂 / 2 掌握了 */
function setMastery(id, level) {
  const map = [0.25, 0.55, 0.9]
  const mastery = map[level] === undefined ? 0.25 : map[level]
  const now = Date.now()
  const next = update(id, {
    mastery,
    status: 'done',
    reps: Math.max(1, (readRaw(id) || {}).reps || 0),
    interval: mastery >= 0.8 ? 7 : 1,
    lastReviewAt: now,
    nextReviewAt: now + (mastery >= 0.8 ? 7 : 1) * DAY
  })
  return next ? decorate(next) : null
}

/** 加入微复习：立刻进入待复习队列 */
function addReview(id) {
  const now = Date.now()
  const raw = readRaw(id)
  const next = update(id, {
    status: 'done',
    nextReviewAt: now,
    lastReviewAt: raw && raw.lastReviewAt ? raw.lastReviewAt : null
  })
  return next ? decorate(next) : null
}

/** 微复习队列：未掌握、优先到期、优先低掌握度 */
function reviewQueue(limit) {
  ensureSeed()
  const max = limit || 6
  return readAll()
    .filter(function (m) { return m.status === 'done' && (m.mastery || 0) < 0.8 })
    .sort(function (a, b) {
      const dueA = (a.nextReviewAt || 0) <= Date.now() ? 0 : 1
      const dueB = (b.nextReviewAt || 0) <= Date.now() ? 0 : 1
      if (dueA !== dueB) return dueA - dueB
      return (a.mastery || 0) - (b.mastery || 0)
    })
    .slice(0, max)
    .map(decorate)
}

/** 推荐练习队列：规则引擎为主（掌握度低 + 久未复习优先），不含 AI 生成 */
function practiceQueue(limit) {
  ensureSeed()
  const max = limit || 5
  const items = readAll()
    .filter(function (m) { return m.status === 'done' })
    .sort(function (a, b) {
      if ((a.mastery || 0) !== (b.mastery || 0)) return (a.mastery || 0) - (b.mastery || 0)
      return (a.lastReviewAt || a.createdAt) - (b.lastReviewAt || b.createdAt)
    })
    .slice(0, max)
  return items.map(function (m) {
    const analysis = m.analysis || {}
    return {
      id: m.id,
      subject: m.subject,
      subjectLabel: m.subjectLabel || subjectLabel(m.subject),
      stem: m.stem,
      userAnswer: m.userAnswer,
      errorType: m.errorType,
      mastery: m.mastery || 0,
      keyIdea: analysis.keyIdea || '',
      steps: analysis.steps || [],
      knowledge: analysis.knowledge || []
    }
  })
}

/** 练习自评：对 +15%，错 -10%，并安排下一次复习 */
function submitPractice(id, correct) {
  const raw = readRaw(id)
  if (!raw) return null
  const now = Date.now()
  const mastery = clamp((raw.mastery || 0) + (correct ? 0.15 : -0.1), 0.05, 1)
  const interval = correct ? Math.min(30, Math.round((raw.interval || 1) * 2)) : 1
  const next = update(id, {
    mastery,
    reps: (raw.reps || 0) + 1,
    interval,
    lastReviewAt: now,
    nextReviewAt: now + interval * DAY,
    status: 'done'
  })
  return next ? decorate(next) : null
}

function sameDay(a, b) {
  const da = new Date(a)
  const db = new Date(b)
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  )
}

/**
 * 学情报告：统计为主，suggestion 是按规则拼出的文案（AI 辅助措辞，可离线生成）。
 * 不依赖 AI 也能完整出报告。
 */
function report() {
  ensureSeed()
  const all = readAll().filter(function (m) { return m.status === 'done' })
  const total = all.length
  const mastered = all.filter(function (m) { return (m.mastery || 0) >= 0.8 }).length
  const sum = all.reduce(function (acc, m) { return acc + (m.mastery || 0) }, 0)
  const avgMastery = total ? Math.round((sum / total) * 100) : 0

  const subjectCount = {}
  const errorCount = {}
  all.forEach(function (m) {
    subjectCount[m.subject] = (subjectCount[m.subject] || 0) + 1
    errorCount[m.errorType] = (errorCount[m.errorType] || 0) + 1
  })

  const bySubject = Object.keys(subjectCount)
    .map(function (key) {
      return {
        value: key,
        label: subjectLabel(key),
        count: subjectCount[key],
        ratio: total ? Math.round((subjectCount[key] / total) * 100) : 0
      }
    })
    .sort(function (a, b) { return b.count - a.count })

  const errorTypes = Object.keys(errorCount)
    .map(function (key) { return { name: key, count: errorCount[key] } })
    .sort(function (a, b) { return b.count - a.count })
    .slice(0, 3)

  const last7 = []
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  for (let i = 6; i >= 0; i--) {
    const day = today.getTime() - i * DAY
    last7.push({
      label: format.weekday(day).replace('周', ''),
      count: all.filter(function (m) { return sameDay(m.createdAt, day) }).length
    })
  }
  const max7 = last7.reduce(function (acc, d) { return Math.max(acc, d.count) }, 0)

  let suggestion = ''
  if (total > 0) {
    const weakSubject = bySubject.length ? bySubject[0].label : '基础题'
    const topError = errorTypes.length ? errorTypes[0].name : '概念不清'
    const weakest = all.slice().sort(function (a, b) { return (a.mastery || 0) - (b.mastery || 0) })[0]
    suggestion =
      '共记录 ' + total + ' 道错题，已掌握 ' + mastered + ' 道，平均掌握度 ' + avgMastery + '%。' +
      '错题最集中在' + weakSubject + '，最常见错因是「' + topError + '」。' +
      '建议先复习「' + (weakest.analysis && weakest.analysis.keyIdea ? weakest.analysis.keyIdea.slice(0, 18) : weakest.stem.slice(0, 14)) + '…」这类题，' +
      '再重做 2 道同类题；做错的题会自动降低掌握度并安排到明天复习。'
  }

  return {
    total,
    mastered,
    avgMastery,
    bySubject,
    errorTypes,
    last7,
    max7,
    suggestion,
    generatedAt: Date.now()
  }
}

/** 录入草稿：防止误退出丢失，提交后清除 */
function saveDraft(draft) {
  storage.set(DRAFT_KEY, draft)
}

function loadDraft() {
  return storage.get(DRAFT_KEY, null)
}

function clearDraft() {
  storage.remove(DRAFT_KEY)
}

module.exports = {
  SUBJECTS,
  ERROR_TYPES,
  ensureSeed,
  stats,
  list,
  get,
  create,
  update,
  remove,
  analyze,
  setMastery,
  addReview,
  reviewQueue,
  practiceQueue,
  submitPractice,
  report,
  subjectLabel,
  saveDraft,
  loadDraft,
  clearDraft
}
