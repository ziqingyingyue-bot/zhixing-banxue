/**
 * 红色书库内容（服务端只读快照）。
 * 由 scripts/sync-books.js 从小程序内容源生成；接入内容后台后改为表查询。
 */
const fs = require('fs')
const path = require('path')

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'books.json'), 'utf8'))
const BOOK_MAP = new Map(DATA.books.map((book) => [book.id, book]))
const LIST_MAP = new Map(DATA.booklists.map((list) => [list.id, list]))

function getBook(id) {
  return BOOK_MAP.get(String(id || '')) || null
}

function getBooklist(id) {
  return LIST_MAP.get(String(id || '')) || null
}

/**
 * 把书转成注入 Prompt 的「唯一可用资料」。
 * deep=true 用于脉络梳理：额外带上全书结构提示，但依然是目录+摘录。
 */
function buildContext(book, opts = {}) {
  if (!book) return ''
  const src = book.source || {}
  const lines = []
  lines.push(`【书籍】《${book.title}》${book.author ? '，' + book.author : ''}，${book.publisher || ''} ${book.year || ''}`)
  lines.push(`分类：${book.category || ''}`)
  lines.push(`简介：${book.intro || ''}`)
  if (book.background) lines.push(`背景：${book.background}`)
  if (Array.isArray(book.toc) && book.toc.length) {
    lines.push('目录：')
    book.toc.forEach((item, index) => lines.push(`${index + 1}. ${item.title}`))
  }
  if (Array.isArray(book.excerpts) && book.excerpts.length) {
    lines.push('经审核摘录（共 ' + book.excerpts.length + ' 条，单条不超过 300 字）：')
    book.excerpts.forEach((item, index) => {
      lines.push(`[${index + 1}] ${item.chapterRef}：${item.content}`)
    })
  }
  lines.push(`版本说明：${src.note || ''}（核验：${src.verifiedBy || ''} ${src.verifiedAt || ''}）`)
  if (opts.deep) {
    lines.push('任务补充：按目录顺序把内容拆成 3~5 个节点，每个节点只依据上面的目录与摘录，不补充资料外内容。')
  }
  return lines.join('\n').slice(0, 5000)
}

module.exports = {
  getBook,
  getBooklist,
  buildContext,
  books: DATA.books,
  booklists: DATA.booklists,
  categories: DATA.categories
}
