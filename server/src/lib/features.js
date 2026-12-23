/**
 * 权益矩阵与额度策略：服务端唯一事实源。
 * 前端 services/entitlement.js 里的 feature 列表仅用于展示，不参与放行。
 */

/**
 * 会员侧 AI 权益的统一标记。
 *
 * 2026-11 起会员不再按「每个功能各给多少次」，而是所有 AI 功能共用一个
 * 每日 token 预算（见 ai_tokens）。因此这些功能的 vip 值不是额度规则，
 * 而是一个语义标记：会员可用，但受共用池约束。
 */
const TOKEN_POOL = 'token_pool'

// 每个 feature：
//   free/vip = true（不限次）| false（不可用）| { limit, period, trial?, unit? } | TOKEN_POOL
//   pack：次数包的 feature key（无则 undefined）
//   unit：'count'（默认）| 'token'，token 表示 limit 的单位是 token 而非次数
const FEATURES = {
  // 会员共用 token 池本身（不出现在商品里，只用于判定与展示）
  ai_tokens: {
    label: 'AI 用量',
    free: false,
    vip: { limit: 210000, period: 'day', unit: 'token' }
  },
  ai_chat: { label: 'AI 问答', free: { limit: 20, period: 'day' }, vip: TOKEN_POOL, pack: 'ai_chat' },
  // 拍照录题：免费独立 5 次/天，会员走 token 池
  image_quota: { label: '拍照录题', free: { limit: 5, period: 'day' }, vip: TOKEN_POOL },
  mistake_deep: {
    label: '深度错题解析',
    free: { limit: 1, period: 'week', trial: true },
    vip: TOKEN_POOL,
    pack: 'mistake_deep'
  },
  mistake_practice: { label: '个性化推题', free: { limit: 3, period: 'day' }, vip: { limit: 100, period: 'day' } },
  study_report: { label: '学情报告', free: { limit: 1, period: 'week', preview: true }, vip: TOKEN_POOL },
  red_today: { label: '今日红色卡片', free: true, vip: true },
  red_archive_7d: { label: '近 7 天回看', free: true, vip: true },
  red_archive_all: { label: '红色历史全量', free: false, vip: true },
  red_topics: { label: '主题合集', free: false, vip: true },
  red_qa: { label: '卡片问答', free: { limit: 3, period: 'day' }, vip: TOKEN_POOL },
  red_deep: { label: '深度解读', free: { limit: 1, period: 'day' }, vip: TOKEN_POOL },
  red_comic: { label: '模板漫画', free: false, vip: true },
  red_report: { label: '红色学习报告', free: false, vip: true },
  cloud_sync: { label: '笔记云同步', free: false, vip: true, requiresFormal: true },
  book_guide: { label: '书库 AI 导读', free: { limit: 3, period: 'day' }, vip: TOKEN_POOL },
  book_deep_guide: { label: '深度导读', free: false, vip: TOKEN_POOL },
  book_path: { label: '主题书单/阅读路径', free: false, vip: true }
}

// 商品只读缓存由 DB products 提供；这里保留 plan 到 feature 的映射规则。
function isQuotaRule(rule) {
  return !!rule && typeof rule === 'object' && Number.isFinite(rule.limit)
}

function isTokenPool(rule) {
  return rule === TOKEN_POOL
}

function periodKey(period, now = new Date()) {
  // 统一按 Asia/Shanghai（UTC+8）切分自然日/自然周
  const local = new Date(now.getTime() + 8 * 3600 * 1000)
  const y = local.getUTCFullYear()
  const m = String(local.getUTCMonth() + 1).padStart(2, '0')
  const d = String(local.getUTCDate()).padStart(2, '0')
  if (period === 'month') return `${y}-${m}`
  if (period === 'week') {
    const date = new Date(Date.UTC(y, local.getUTCMonth(), local.getUTCDate()))
    const day = date.getUTCDay() || 7
    const monday = new Date(date)
    monday.setUTCDate(date.getUTCDate() - day + 1)
    return `W${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, '0')}-${String(
      monday.getUTCDate()
    ).padStart(2, '0')}`
  }
  return `${y}-${m}-${d}`
}

/**
 * 计算某个 feature 当前是否可用。
 * @param {string} feature
 * @param {{vipActive:boolean, formal:boolean, packRemaining:number,
 *          usage:{free?:number, vip?:number},
 *          tokenRemaining?:number}} state
 *        usage 为当前周期已用次数/已用 token；
 *        tokenRemaining 为会员共用池剩余 token（仅在 feature 走 TOKEN_POOL 时需要）
 * @returns {{allowed:boolean, source:'free'|'vip'|'pack'|'none', limit:number|null,
 *            used:number, remaining:number|null, period:string|null,
 *            unit?:string, trial?:boolean, preview?:boolean}}
 */
function resolveAccess(feature, state = {}) {
  const rule = FEATURES[feature]
  if (!rule) throw new Error(`未知权益项: ${feature}`)
  const { vipActive = false, formal = false, packRemaining = 0, usage = {}, tokenRemaining = 0 } = state
  const base = { limit: null, used: 0, remaining: null, period: null, trial: false, preview: false }

  if (rule.requiresFormal && !formal) return { allowed: false, source: 'none', ...base }

  // 1) 不限次权益
  if (rule.free === true) return { allowed: true, source: 'free', ...base }
  if (vipActive && rule.vip === true) return { allowed: true, source: 'vip', ...base }

  // 2) 会员共用 token 池：池里还有量就放行；用完了退回次数包；都没有则拒绝
  if (vipActive && isTokenPool(rule.vip)) {
    if (tokenRemaining > 0) {
      return { allowed: true, source: 'vip', limit: null, used: 0, remaining: null, period: 'day', unit: 'token' }
    }
    if (rule.pack && packRemaining > 0) {
      return { allowed: true, source: 'pack', limit: null, used: 0, remaining: packRemaining, period: 'day', unit: 'count' }
    }
    return { allowed: false, source: 'none', limit: null, used: 0, remaining: 0, period: 'day', unit: 'token' }
  }

  // 3) 每日/每周额度：会员优先，其次免费
  const quotaRule = vipActive && isQuotaRule(rule.vip) ? rule.vip : isQuotaRule(rule.free) ? rule.free : null
  if (quotaRule) {
    const used = Number((vipActive ? usage.vip : usage.free) || 0)
    const remaining = Math.max(0, quotaRule.limit - used)
    const period = quotaRule.period
    const unit = quotaRule.unit || 'count'
    if (remaining > 0) {
      return {
        allowed: true,
        source: vipActive ? 'vip' : 'free',
        limit: quotaRule.limit,
        used,
        remaining,
        period,
        unit,
        trial: !!quotaRule.trial,
        preview: !!quotaRule.preview
      }
    }
    // 当日额度用完，继续看次数包
    if (rule.pack && packRemaining > 0) {
      return { allowed: true, source: 'pack', limit: null, used: 0, remaining: packRemaining, period, unit: 'count' }
    }
    return { allowed: false, source: 'none', limit: quotaRule.limit, used, remaining: 0, period, unit }
  }

  // 4) 纯次数包权益（免费与会员都不含）
  if (rule.pack && packRemaining > 0) {
    return { allowed: true, source: 'pack', limit: null, used: 0, remaining: packRemaining, period: null, unit: 'count' }
  }

  // 5) 会员专属但当前非会员
  return { allowed: false, source: 'none', ...base }
}

/** 返回给客户端的权益矩阵摘要（不含内部用量） */
function matrix() {
  return Object.entries(FEATURES).map(([key, rule]) => ({
    key,
    label: rule.label,
    free: rule.free === true ? 'included' : rule.free === false ? 'locked' : { ...rule.free },
    vip: rule.vip === true ? 'included' : rule.vip === false ? 'locked' : { ...rule.vip },
    pack: rule.pack || null,
    requiresFormal: !!rule.requiresFormal
  }))
}

module.exports = { FEATURES, resolveAccess, periodKey, matrix }
