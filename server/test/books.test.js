/**
 * 红色书库内容注入单测。
 * 运行：node test/books.test.js
 */
const assert = require('node:assert')
const books = require('../src/content/books')

let passed = 0
function it(name, fn) {
  fn()
  passed += 1
  console.log('  ✓ ' + name)
}

console.log('books')

it('快照包含 10 本书、3 个书单与分类', () => {
  assert.strictEqual(books.books.length, 10)
  assert.strictEqual(books.booklists.length, 3)
  assert.ok(books.categories.includes('全部'))
})

it('按 id 取书，未知 id 返回 null', () => {
  const book = books.getBook('rb_01')
  assert.ok(book)
  assert.ok(book.title)
  assert.strictEqual(books.getBook('rb_999'), null)
  assert.strictEqual(books.getBook(undefined), null)
})

it('资料包含书目、目录与摘录，且不声称全文', () => {
  const ctx = books.buildContext(books.getBook('rb_01'))
  assert.ok(ctx.includes('简介：'))
  assert.ok(ctx.includes('目录：'))
  assert.ok(ctx.includes('经审核摘录'))
  assert.ok(!ctx.includes('全文如下'))
})

it('脉络梳理在资料基础上追加任务补充', () => {
  const book = books.getBook('rb_01')
  const deep = books.buildContext(book, { deep: true })
  assert.ok(deep.includes('任务补充'))
  assert.ok(deep.length >= books.buildContext(book).length)
})

it('资料长度有上限，空书返回空串', () => {
  assert.ok(books.buildContext(books.getBook('rb_01'), { deep: true }).length <= 5000)
  assert.strictEqual(books.buildContext(null), '')
})

console.log(`books: ${passed} passed`)
