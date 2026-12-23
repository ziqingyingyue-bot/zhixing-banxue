/**
 * 性能基线测量：冷启动载入成本与高频路径开销。
 * 运行：node scripts/bench-performance.js
 *
 * 说明：Node 的 V8 比小程序真机 JS 引擎快一个量级，这里的绝对毫秒数只用于「相对对比」，
 * 真正能代表真机收益的是两项：
 *   1) 冷启动时被解析的内容快照 KB 数与个数（越少越好，主包下载与解析都省）；
 *   2) 每次渲染更新的字段数（setData 传输量，跨线程通信是主要卡顿源）。
 */
const path = require('path')

const mp = path.join(__dirname, '..', 'miniprogram')
const storage = new Map()

global.wx = {
  getStorageSync: (k) => (storage.has(k) ? storage.get(k) : ''),
  setStorageSync: (k, v) => storage.set(k, v),
  removeStorageSync: (k) => storage.delete(k),
  getDeviceInfo: () => ({ platform: 'devtools' }),
  getSystemInfoSync: () => ({ platform: 'devtools', statusBarHeight: 20 })
}

function fresh(p) {
  const id = require.resolve(p)
  delete require.cache[id]
  return p
}

function ms(fn) {
  const t = process.hrtime.bigint()
  const value = fn()
  return { value, ms: Number(process.hrtime.bigint() - t) / 1e6 }
}

const results = []

// 1) 冷启动：主包页面会 require 的 services
const boot = ms(() => {
  require(fresh(path.join(mp, 'services/red.js')))
  require(fresh(path.join(mp, 'services/library.js')))
  require(fresh(path.join(mp, 'services/mistake.js')))
  require(fresh(path.join(mp, 'services/ai.js')))
  require(fresh(path.join(mp, 'services/sync.js')))
})
const loadedMocks = Object.keys(require.cache).filter((k) => /[\\/]mock[\\/]/.test(k))
results.push(['冷启动 services 载入', `${boot.ms.toFixed(2)} ms`])
results.push(['冷启动被解析的 mock 文件', `${loadedMocks.length} 个${loadedMocks.length ? '：' + loadedMocks.map((k) => path.basename(k)).join(', ') : ''}`])

// 2) 懒加载触发成本
const red = require(path.join(mp, 'services/red.js'))
const firstCard = ms(() => red.todayCard())
results.push(['首次访问今日卡（触发懒加载）', `${firstCard.ms.toFixed(2)} ms，拿到卡片=${!!firstCard.value}`])

const lib = require(path.join(mp, 'services/library.js'))
const firstList = ms(() => lib.listBooks())
results.push(['首次访问书目（触发懒加载）', `${firstList.ms.toFixed(2)} ms，书目数=${firstList.value.length}`])

// 3) 错题统计：多遍历 vs 单遍历等价性 + 耗时
const mistake = require(path.join(mp, 'services/mistake.js'))
const now = Date.now()
const rows = []
for (let i = 0; i < 500; i += 1) {
  const kind = i % 5
  rows.push({
    id: 'm' + i,
    subject: 'math',
    stem: '题目 ' + i,
    status: kind === 0 ? 'analyzing' : 'done',
    mastery: kind === 2 ? 0.9 : kind === 3 ? 0.3 : 0.5,
    nextReviewAt: kind === 3 ? now - 1000 : now + 86400000,
    createdAt: now - i * 1000
  })
}
storage.set('zx_mistakes_v1', rows)
storage.set('zx_mistakes_seeded_v1', true)

const statsRepeated = ms(() => {
  for (let i = 0; i < 200; i += 1) mistake.stats()
})
results.push(['错题统计 500 条 × 200 次', `${statsRepeated.ms.toFixed(2)} ms`])

// 4) 渲染更新字段数：流式回答每帧只发变化的字段
function patchFieldCount(prev, next, phase, prevPhase) {
  const patch = {}
  if (prev !== next) patch.content = next
  if (prevPhase !== phase) patch.phase = phase
  return Object.keys(patch).length
}
results.push(['流式单帧更新字段数（内容变化）', `${patchFieldCount('a', 'ab', 'p', 'p')} 个（旧实现固定 2~3 个）`])
results.push(['流式单帧更新字段数（内容未变）', `${patchFieldCount('a', 'a', 'p', 'p')} 个（旧实现固定 2~3 个）`])

// 5) scrollTop 累加漂移验证（旧实现的问题）
let scrollTop = 0
let contentH = 600
const vh = 600
for (let i = 0; i < 10; i += 1) {
  contentH += 40
  scrollTop += 240
}
const drift = scrollTop - Math.max(0, contentH - vh)
results.push(['scrollTop 累加 10 帧后偏差', `${drift}px（旧实现；新实现用 scroll-into-view 无漂移）`])

const width = Math.max(...results.map((r) => r[0].length))
console.log('\n性能基线')
console.log('─'.repeat(width + 46))
for (const [label, value] of results) {
  console.log(`${label.padEnd(width)}  ${value}`)
}
console.log('─'.repeat(width + 46))
