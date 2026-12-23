/**
 * 页面级冒烟：在 Node 里用轻量 wx / App / Page 桩加载每个页面脚本，
 * 跑 onLoad → onShow → onUnload，捕获同步异常与未处理的 Promise 拒绝。
 * 只验证 JS 生命周期与数据组装，不替代微信开发者工具的真机渲染。
 * 运行：node scripts/smoke-pages.js
 */
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..', 'miniprogram')
const storage = new Map()
const rejection = []

process.on('unhandledRejection', (err) => {
  rejection.push(err)
})

function query() {
  const q = {
    _cb: null,
    in() {
      return q
    },
    select() {
      return q
    },
    selectAll() {
      return q
    },
    fields() {
      return q
    },
    boundingClientRect(cb) {
      q._cb = cb
      return q
    },
    exec(cb) {
      const fn = q._cb || cb
      if (fn) fn([{ height: 600, width: 375, top: 0, bottom: 600 }])
      return q
    }
  }
  return q
}

function noop() {}
function makeRequest() {
  return {
    abort: noop
  }
}

global.wx = {
  getStorageSync: (key) => (storage.has(key) ? storage.get(key) : ''),
  setStorageSync: (key, value) => storage.set(key, value),
  removeStorageSync: (key) => storage.delete(key),
  getWindowInfo: () => ({ statusBarHeight: 20, windowWidth: 375, windowHeight: 667, safeArea: { top: 20, bottom: 647 } }),
  getSystemInfoSync: () => ({ platform: 'devtools', statusBarHeight: 20, windowWidth: 375, windowHeight: 667, safeArea: { top: 20, bottom: 647 } }),
  getDeviceInfo: () => ({ platform: 'devtools' }),
  getAppBaseInfo: () => ({ SDKVersion: '3.5.5', theme: 'light' }),
  getMenuButtonBoundingClientRect: () => ({ top: 24, bottom: 56, left: 280, width: 87, height: 32 }),
  getNetworkType: (opts) => {
    if (opts && opts.success) opts.success({ networkType: 'wifi' })
  },
  onNetworkStatusChange: noop,
  offNetworkStatusChange: noop,
  onThemeChange: noop,
  on: noop,
  off: noop,
  nextTick: (cb) => setTimeout(cb, 0),
  showToast: noop,
  hideToast: noop,
  showLoading: noop,
  hideLoading: noop,
  showModal: (opts) => {
    if (opts && opts.success) opts.success({ confirm: false, cancel: true })
  },
  showActionSheet: (opts) => {
    if (opts && opts.success) opts.success({ tapIndex: 0 })
  },
  navigateTo: noop,
  redirectTo: noop,
  switchTab: noop,
  navigateBack: noop,
  vibrateShort: noop,
  pageScrollTo: noop,
  stopPullDownRefresh: noop,
  setNavigationBarTitle: noop,
  createSelectorQuery: query,
  createIntersectionObserver: () => ({
    relativeTo: () => ({ observe: noop, disconnect: noop }),
    relativeToViewport: () => ({ observe: noop, disconnect: noop }),
    observe: noop,
    disconnect: noop
  }),
  login: (opts) => {
    if (opts && opts.success) opts.success({ code: 'mock' })
  },
  request: (opts) => {
    if (opts && opts.fail) setTimeout(() => opts.fail({ errMsg: 'request:fail mock' }), 0)
    return makeRequest()
  },
  requestPayment: (opts) => {
    if (opts && opts.fail) setTimeout(() => opts.fail({ errMsg: 'requestPayment:fail mock' }), 0)
  },
  canIUse: () => true,
  openPrivacyContract: noop,
  getAccountInfoSync: () => ({ miniProgram: { appId: 'touristappid' } })
}

let appDef = { globalData: { networkOnline: true } }
global.App = (def) => {
  appDef = def
}
global.getApp = () => appDef
global.Page = (def) => {
  global.__pageDef = def
}

function loadDef(file) {
  delete require.cache[require.resolve(file)]
  global.__pageDef = null
  require(file)
  return global.__pageDef
}

function createInstance(def) {
  const instance = {
    data: JSON.parse(JSON.stringify(def.data || {}))
  }
  Object.keys(def).forEach((key) => {
    if (key !== 'data') instance[key] = def[key]
  })
  instance.setData = function setData(patch, cb) {
    Object.keys(patch || {}).forEach((key) => {
      if (key.includes('.')) {
        const parts = key.split('.')
        let cur = this.data
        for (let i = 0; i < parts.length - 1; i += 1) {
          if (!cur[parts[i]]) cur[parts[i]] = {}
          cur = cur[parts[i]]
        }
        cur[parts[parts.length - 1]] = patch[key]
      } else {
        this.data[key] = patch[key]
      }
    })
    if (typeof cb === 'function') cb()
  }
  return instance
}

const OPTIONS = {
  'pages/chat/index': {},
  'pages/mistake/index': {},
  'pages/diary/index': {},
  'pages/library/index': {},
  'pages/mine/index': {},
  'subpkg-mistake/pages/edit/edit': {},
  'subpkg-mistake/pages/detail/detail': { id: 'm1' },
  'subpkg-mistake/pages/practice/practice': { mode: 'review' },
  'subpkg-mistake/pages/report/report': {},
  'subpkg-diary/pages/detail/detail': { id: 'rc_01' },
  'subpkg-diary/pages/calendar/calendar': {},
  'subpkg-diary/pages/topic/topic': {},
  'subpkg-diary/pages/note/note': {},
  'subpkg-diary/pages/mine/mine': {},
  'subpkg-library/pages/book/book': { id: 'rb_01' },
  'subpkg-library/pages/list/list': {},
  'subpkg-library/pages/mine/mine': {},
  'subpkg-mine/pages/membership/membership': {},
  'subpkg-legal/pages/agreement/agreement': { type: 'privacy' }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function runPage(route) {
  const folder = path.join(root, route)
  const jsFile = folder + '.js'
  if (!fs.existsSync(jsFile)) throw new Error('缺少 ' + route + '.js')
  const def = loadDef(jsFile)
  if (!def) throw new Error('Page() 未注册：' + route)
  const instance = createInstance(def)
  const options = OPTIONS[route] || {}
  if (typeof instance.onLoad === 'function') await instance.onLoad(options)
  if (typeof instance.onShow === 'function') await instance.onShow()
  await sleep(300)
  if (typeof instance.onHide === 'function') instance.onHide()
  if (typeof instance.onUnload === 'function') instance.onUnload()
  if (!instance.data || typeof instance.data !== 'object') throw new Error('data 不是对象')
}

async function main() {
  const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'))
  const routes = appJson.pages.slice()
  appJson.subPackages.forEach((pkg) => pkg.pages.forEach((p) => routes.push(pkg.root + '/' + p)))
  let failed = 0
  for (const route of routes) {
    rejection.length = 0
    try {
      await runPage(route)
      if (rejection.length) {
        failed += 1
        console.log('  ✗ ' + route + ' → 未处理拒绝: ' + (rejection[0] && rejection[0].message))
      } else {
        console.log('  ✓ ' + route)
      }
    } catch (err) {
      failed += 1
      console.log('  ✗ ' + route + ' → ' + err.message)
      if (process.env.VERBOSE) console.log(err.stack)
    }
  }
  if (failed) {
    console.error('FAILED: ' + failed + '/' + routes.length)
    process.exit(1)
  }
  console.log('OK: ' + routes.length + ' pages smoke passed')
  process.exit(0)
}

main()
