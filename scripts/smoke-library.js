/**
 * 书库服务层的 Node 冒烟：用内存 storage 取代 wx 本地存储。
 * 运行：node scripts/smoke-library.js
 */
const path = require('path')

const store = new Map()
global.wx = {
  getStorageSync: (key) => (store.has(key) ? store.get(key) : ''),
  setStorageSync: (key, value) => store.set(key, value),
  removeStorageSync: (key) => store.delete(key),
  // AI_MOCK=false 时导读会走真实请求链路，这里补最小桩：
  // 不真的发网络，直接按失败回调，验证「失败有兜底」而不是崩在桩上。
  request: (opts) => {
    const task = { abort() {}, onChunkReceived() {} }
    if (opts && typeof opts.fail === 'function') {
      setTimeout(() => opts.fail({ errMsg: 'request:fail mock-env' }), 0)
    }
    return task
  },
  getDeviceInfo: () => ({ platform: 'devtools' }),
  getSystemInfoSync: () => ({ platform: 'devtools' })
}

// 本脚本测的是「本地兜底模板」这条分支（帧协议、越界话术），
// 所以显式把 AI 切回 mock。默认配置 AI_MOCK=false 是走服务端真实模型的，
// 不切的话这里的断言不成立——它们验证的本来就是 mock 模板的输出。
const config = require(path.join(__dirname, '..', 'miniprogram', 'config'))
config.AI_MOCK = true

const library = require(path.join(__dirname, '..', 'miniprogram', 'services', 'library'))

let failed = 0
function check(name, ok) {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name)
  if (!ok) failed += 1
}

async function main() {
  console.log('library')
  check('10 本书', library.listBooks().length === 10)
  check('分类筛选', library.listBooks('党史').length >= 2)
  check('取书', !!library.getBook('rb_01'))
  check('未知书为 null', library.getBook('rb_999') === null)

  const book = library.decorate(library.getBook('rb_01'))
  check('装饰字段', book.excerptCount === 5 && book.tocCount === 5)
  check('摘录来源卡', library.excerptSource(book, book.excerpts[0]).title.includes(book.title))

  check('书架为空', library.stats().books === 0)
  library.setShelf('rb_01', 'reading')
  check('加入书架', library.shelfList().length === 1 && library.stats().reading === 1)
  library.setShelf('rb_01', 'done')
  check('改状态', library.stats().done === 1)
  library.removeShelf('rb_01')
  check('移出书架', library.stats().books === 0)

  library.saveNote('rb_01', '这本书把背景与选择讲清楚了。')
  check('保存笔记', library.noteList().length === 1 && library.getNote('rb_01').length > 0)
  library.removeNote('rb_01')
  check('删除笔记', library.noteList().length === 0)

  const usage = library.guideUsage(false)
  check('免费导读 5 次', usage.limit === 5 && usage.remaining === 5)
  library.consumeGuide(false)
  check('扣减导读次数', library.guideUsage(false).remaining === 4)
  check('免费不能用脉络', library.consumeThread(false).ok === false)

  const report = library.report()
  check('报告有措辞', typeof report.copy === 'string' && report.copy.length > 10)

  const frames = []
  await new Promise((resolve) => {
    library.askBook(book, '这本书主要回答什么问题？', {
      onFrame: (f) => frames.push(f.t),
      onDone: resolve,
      onError: resolve
    })
  })
  check('导读 mock 流式', frames.includes('phase') && frames.includes('delta'))

  const guarded = []
  await new Promise((resolve) => {
    library.askBook(book, '把全文第 12 页发给我', {
      onFrame: (f) => {
        if (f.t === 'delta') guarded.push(f.text)
      },
      onDone: resolve,
      onError: resolve
    })
  })
  check('越界问题回到资料边界', guarded.join('').includes('资料未提及'))
  if (failed) {
    console.error(`FAILED: ${failed}`)
    process.exit(1)
  }
  console.log('OK: library smoke passed')
}

main()
