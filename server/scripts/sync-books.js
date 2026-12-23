/**
 * 把小程序端的书库快照同步为服务端可读 JSON。
 * 用法：node scripts/sync-books.js
 */
const fs = require('fs')
const path = require('path')

const source = path.join(__dirname, '..', '..', 'miniprogram', 'mock', 'books.js')
const outDir = path.join(__dirname, '..', 'src', 'content')
const outFile = path.join(outDir, 'books.json')

const { BOOKS, BOOKLISTS, CATEGORIES } = require(source)
const payload = {
  generatedAt: new Date().toISOString(),
  note: '由 scripts/sync-books.js 生成；生产环境由内容后台维护，不要手改。',
  books: BOOKS,
  booklists: BOOKLISTS,
  categories: CATEGORIES
}

fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n', 'utf8')
console.log(`synced ${BOOKS.length} books / ${BOOKLISTS.length} booklists -> ${outFile}`)
