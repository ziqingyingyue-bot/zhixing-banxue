/**
 * 把小程序端的内容快照同步为服务端可读的 JSON。
 *
 * 目的：AI 只能依据服务端持有的资料回答，客户端不能自带 context。
 * 现在内容仍以 miniprogram/mock/redcontent.js 为单一源；接入内容后台后，
 * 服务端改为直接读 daily_cards 表，本脚本即可下线。
 *
 * 用法：node scripts/sync-red-content.js
 */
const fs = require('fs')
const path = require('path')

const source = path.join(__dirname, '..', '..', 'miniprogram', 'mock', 'redcontent.js')
const outDir = path.join(__dirname, '..', 'src', 'content')
const outFile = path.join(outDir, 'red-cards.json')

const { CARDS, TOPICS } = require(source)
const payload = {
  generatedAt: new Date().toISOString(),
  note: '由 scripts/sync-red-content.js 生成；生产环境由内容后台维护，不要手改。',
  cards: CARDS,
  topics: TOPICS
}

fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n', 'utf8')
console.log(`synced ${CARDS.length} cards / ${TOPICS.length} topics -> ${outFile}`)
