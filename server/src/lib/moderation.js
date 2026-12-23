/**
 * 内容安全：
 * 1) 本地词表负责即时拦截（每帧都跑，避免违规内容先展示）；
 * 2) 生产使用微信 msgSecCheck 做完整校验（输入一次、输出收尾一次）。
 * 审核接口不可用时按 MODERATION_FAIL_OPEN 决定放行或拒绝，结果写入 moderation_degraded 供监控。
 *
 * 注意：本地词表只是兜底，不能替代平台审核；禁止把词表返回给客户端。
 */
const config = require('../config')
const { getAccessToken } = require('../services/wechat')

const BLOCK_RULES = [
  { category: 'porn', words: ['色情', '裸聊', '成人视频', '约炮'] },
  { category: 'violence', words: ['自杀', '自残', '恐怖袭击', '砍人', '校园暴力'] },
  { category: 'illegal', words: ['赌博', '博彩', '毒品', '制毒', '枪支', '代开发票', '办假证'] },
  { category: 'academic', words: ['代写作业', '帮我作弊', '考试答案买卖'] }
]

function scanLocal(text) {
  const str = String(text || '')
  if (!str) return { blocked: false }
  const lower = str.toLowerCase()
  for (const rule of BLOCK_RULES) {
    for (const word of rule.words) {
      if (lower.includes(word)) return { blocked: true, category: rule.category, term: word }
    }
  }
  return { blocked: false }
}

/**
 * @returns {{ok:boolean, category?:string, degraded?:boolean, reason?:string}}
 */
async function checkText(text, { openid = '', scene = 'ai_chat' } = {}) {
  const local = scanLocal(text)
  if (local.blocked) return { ok: false, category: local.category, degraded: false, reason: 'LOCAL_BLOCK' }

  if (config.moderation.provider !== 'wechat') return { ok: true, degraded: false }

  try {
    const token = await getAccessToken()
    const res = await fetch(`https://api.weixin.qq.com/wxa/msg_sec_check?access_token=${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: 2,
        openid,
        scene: 2,
        content: String(text).slice(0, 2500)
      }),
      signal: AbortSignal.timeout(5000)
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || (data.errcode && data.errcode !== 0)) {
      throw Object.assign(new Error('MSG_SEC_CHECK_FAILED'), { detail: data.errmsg || res.status })
    }
    const result = data.result || {}
    const suggest = result.suggest
    if (suggest === 'pass') return { ok: true, degraded: false }
    return { ok: false, category: result.label || 'risky', degraded: false, reason: 'WX_' + suggest }
  } catch (err) {
    // 审核服务异常：不把技术错误暴露给用户，按配置放行并标记降级
    if (config.moderation.failOpen) return { ok: true, degraded: true, reason: 'MODERATION_UNAVAILABLE' }
    return { ok: false, degraded: true, reason: 'MODERATION_UNAVAILABLE' }
  }
}

module.exports = { scanLocal, checkText, BLOCK_RULES }
