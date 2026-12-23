/**
 * 权益与额度：显示层只读服务端结果，不在本地推断是否会员。
 */
const api = require('./api')
const auth = require('./auth')

const FEATURE_LABELS = {
  ai_chat: 'AI 对话',
  ai_tokens: 'AI 用量',
  image_quota: '拍照录题',
  mistake_deep: '错题深度解析',
  mistake_practice: '个性化推题',
  study_report: '学情报告',
  red_today: '今日红色卡',
  red_archive_7d: '近 7 天回看',
  red_archive_all: '全部历史卡片',
  red_topics: '主题合集',
  red_qa: '卡片问答',
  red_comic: '模板漫画配图',
  red_report: '红色学习报告',
  red_deep: '卡片深度解读',
  cloud_sync: '云同步',
  book_guide: '书库 AI 导读',
  book_deep_guide: '深度导读',
  book_path: '阅读路径'
}

function isRemote() {
  return auth.isRemote()
}

function getOverview() {
  if (!isRemote()) {
    return Promise.resolve({ items: [], vipValidTo: null, remote: false })
  }
  return api.get('/api/me/entitlements').then((body) => Object.assign({ remote: true }, body.data))
}

function findItem(overview, feature) {
  const items = (overview && overview.items) || []
  return items.find((item) => item.feature === feature) || null
}

/**
 * AI 额度视图。
 *
 * 两种口径：
 *   会员 —— 所有 AI 功能共用一个每日 token 池（服务端 ai_tokens），
 *           这里返回 unit='token' 与池的用量，页面显示「约剩 N 次」；
 *   免费 —— 按次（ai_chat 20 次/日），unit='count'。
 */
function aiQuota(overview) {
  const item = findItem(overview, 'ai_chat')
  if (!item) return null

  const pool = overview && overview.tokenPool
  const isTokenMode = item.unit === 'token' && pool && pool.limit > 0

  if (isTokenMode) {
    // 21 万 token ≈ 70 次普通调用，按比例折算成「次」给学生看
    const perCall = pool.limit / 70
    return {
      feature: 'ai_chat',
      label: item.label || FEATURE_LABELS.ai_chat,
      unit: 'token',
      tokenLimit: pool.limit,
      tokenUsed: pool.used,
      tokenRemaining: pool.remaining,
      remaining: Math.floor(pool.remaining / perCall),
      limit: 70,
      used: Math.floor(pool.used / perCall),
      period: 'day',
      source: item.source
    }
  }

  return {
    feature: 'ai_chat',
    label: item.label || FEATURE_LABELS.ai_chat,
    unit: 'count',
    remaining: item.remaining,
    limit: item.limit,
    used: item.used,
    period: item.period,
    source: item.source
  }
}

/** 拍照录题额度（免费 5 次/天；会员走 token 池，返回 null 表示不计次） */
function imageQuota(overview) {
  const item = findItem(overview, 'image_quota')
  if (!item) return null
  if (item.unit === 'token') return { unit: 'token', unlimitedWithinPool: true }
  return {
    unit: 'count',
    remaining: item.remaining,
    limit: item.limit,
    used: item.used,
    period: item.period
  }
}

/**
 * 会员有效期。
 *
 * 注意服务端返回的结构是 { vip: { active, validTo, kind }, items: [...] }，
 * 有效期在 overview.vip.validTo 里，不是顶层的 vipValidTo。
 * 早期代码读错了层级，导致 isVip() 永远 false、页面永远显示「免费版」。
 */
function vipValidTo(overview) {
  if (!overview) return null
  // 兼容两种结构：{ vip: { validTo } } 与顶层 { vipValidTo }
  if (overview.vip && overview.vip.validTo) return overview.vip.validTo
  if (overview.vipValidTo) return overview.vipValidTo
  return null
}

function isVip(overview) {
  const validTo = vipValidTo(overview)
  if (!validTo) return false
  const ts = new Date(validTo).getTime()
  return Number.isFinite(ts) && ts > Date.now()
}

module.exports = { FEATURE_LABELS, getOverview, findItem, aiQuota, imageQuota, isVip, isRemote, vipValidTo }
