/**
 * 红色卡片内容（服务端只读快照）。
 *
 * 由 scripts/sync-red-content.js 从小程序内容源生成；接入内容后台后换成表查询。
 * 对外只暴露 getCard / buildContext，避免把整份内容带进响应。
 */
const fs = require('fs')
const path = require('path')

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'red-cards.json'), 'utf8'))
const CARD_MAP = new Map(DATA.cards.map((card) => [card.id, card]))
const TOPIC_MAP = new Map(DATA.topics.map((topic) => [topic.id, topic]))

function getCard(id) {
  return CARD_MAP.get(String(id || '')) || null
}

function getTopic(id) {
  return TOPIC_MAP.get(String(id || '')) || null
}

/**
 * 把卡片转成注入 Prompt 的「唯一可用资料」。
 * deep=true 时额外带上可展开的分析角度（会员权益），普通问答不带。
 */
function buildContext(card, opts = {}) {
  if (!card) return ''
  const src = card.source || {}
  const lines = []
  lines.push(`【卡片】${card.title}（${card.period || ''}）`)
  lines.push(`摘要：${card.summary || ''}`)
  if (Array.isArray(card.paragraphs) && card.paragraphs.length) {
    lines.push('正文：')
    card.paragraphs.forEach((p) => lines.push(p))
  }
  lines.push(
    `来源：${src.publisher || ''}《${src.title || ''}》${src.author ? '，' + src.author : ''}${
      src.edition ? '，' + src.edition : ''
    }${src.note ? '。' + src.note : ''}（审核：${src.verifiedBy || ''} ${src.verifiedAt || ''}）`
  )
  if (Array.isArray(card.guidePoints) && card.guidePoints.length) {
    lines.push('阅读提示：' + card.guidePoints.join('；'))
  }
  if (opts.deep && Array.isArray(card.deepPoints) && card.deepPoints.length) {
    lines.push('可展开的分析角度：' + card.deepPoints.join('；'))
  }
  return lines.join('\n').slice(0, 3000)
}

module.exports = {
  getCard,
  getTopic,
  buildContext,
  cards: DATA.cards,
  topics: DATA.topics
}
