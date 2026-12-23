/**
 * 静态自检：JSON 可解析、JS 语法、WXML 标签配对、页面/组件文件齐全、违禁词、wx.request 白名单。
 * 运行：node scripts/validate.js
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..', 'miniprogram')
const errors = []
const warnings = []

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    const stat = fs.statSync(full)
    if (stat.isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

const files = walk(ROOT)
const jsFiles = files.filter((f) => f.endsWith('.js'))
const jsonFiles = files.filter((f) => f.endsWith('.json'))
const wxmlFiles = files.filter((f) => f.endsWith('.wxml'))

// 1) JSON
for (const file of jsonFiles) {
  try {
    JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    errors.push(`JSON 解析失败 ${file}: ${err.message}`)
  }
}

// 2) JS 语法
for (const file of jsFiles) {
  try {
    // eslint-disable-next-line no-new-func
    new Function(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    errors.push(`JS 语法错误 ${file}: ${err.message}`)
  }
}

// 3) app.json 页面与组件文件齐全
const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'))
const pages = [...app.pages]
for (const pkg of app.subPackages || []) {
  for (const page of pkg.pages) pages.push(`${pkg.root}/${page}`)
}
for (const page of pages) {
  for (const ext of ['js', 'wxml', 'wxss', 'json']) {
    const file = path.join(ROOT, `${page}.${ext}`)
    if (!fs.existsSync(file)) errors.push(`缺少页面文件 ${page}.${ext}`)
  }
}
for (const [name, comp] of Object.entries(app.usingComponents || {})) {
  const base = path.join(ROOT, comp.replace(/^\//, ''))
  for (const ext of ['js', 'wxml', 'wxss', 'json']) {
    if (!fs.existsSync(`${base}.${ext}`)) errors.push(`组件 ${name} 缺少 ${comp}.${ext}`)
  }
}
for (const item of (app.tabBar && app.tabBar.list) || []) {
  for (const key of ['iconPath', 'selectedIconPath']) {
    if (item[key] && !fs.existsSync(path.join(ROOT, item[key]))) errors.push(`缺少图标 ${item[key]}`)
  }
}

// 4) WXML 标签配对（仅检查非自闭合标签）
const VOID = new Set(['input', 'image', 'icon', 'progress', 'slider', 'switch', 'video', 'canvas', 'map', 'web-view', 'ad'])
for (const file of wxmlFiles) {
  const source = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  const stack = []
  const re = /<\/?([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g
  let m
  while ((m = re.exec(source))) {
    const raw = m[0]
    const tag = m[1]
    if (raw.endsWith('/>')) continue
    if (raw.startsWith('</')) {
      const top = stack.pop()
      if (top !== tag) errors.push(`WXML 标签不配对 ${file}: 期望 </${top || '?'}>，实际 </${tag}>`)
    } else if (!VOID.has(tag)) {
      stack.push(tag)
    }
  }
  if (stack.length) errors.push(`WXML 未闭合 ${file}: ${stack.slice(-3).join(', ')}`)
}

// 5) 违禁词
const BANNED = ['搜题', '拍照解题', '秒出答案', '找答案', '识题', 'OCR', '题库']
for (const file of files.filter((f) => /\.(js|wxml|json|wxss)$/.test(f))) {
  const text = fs.readFileSync(file, 'utf8')
  for (const word of BANNED) {
    if (text.includes(word)) errors.push(`违禁词「${word}」${file}`)
  }
}

// 6) wx.request 白名单（页面不得直接请求）
const REQUEST_ALLOWED = new Set(['services/api.js', 'services/auth.js', 'services/ai.js'])
for (const file of jsFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/')
  const text = fs.readFileSync(file, 'utf8')
  if (/wx\.request\s*\(/.test(text) && !REQUEST_ALLOWED.has(rel)) {
    errors.push(`页面/模块直接使用 wx.request：${rel}`)
  }
}

// 7) 直接硬编码密钥检查
for (const file of files.filter((f) => f.endsWith('.js'))) {
  const text = fs.readFileSync(file, 'utf8')
  if (/v3_[A-Za-z0-9]{20,}|api[_-]?key\s*[:=]\s*['"][A-Za-z0-9]{16,}/i.test(text)) {
    errors.push(`疑似硬编码密钥 ${file}`)
  }
}

/**
 * 7.5) 「用了但没引入」检查。
 *
 * 起因：chat/index.js 里写了 api.post(...)，却忘了 require('../../services/api')。
 * 结果是运行到那一行抛 ReferenceError，又被包在 setTimeout 里没人捕获，
 * 页面就永远停在「上传中」——编译能过、静态检查也过，只有真跑才会暴露。
 * 这里按已知的 service 名逐个核对：只要文件里出现 `name.方法(` 就必须有对应 require。
 */
const WATCHED_MODULES = ['api', 'auth', 'ai', 'entitlement', 'quota', 'storage', 'track', 'config', 'aiSettings']
for (const file of jsFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/')
  const text = fs.readFileSync(file, 'utf8')
  // 去掉注释，避免文档里写的示例被误判
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
  for (const name of WATCHED_MODULES) {
    // 注意：方法调用可能换行书写（api\n  .post(...)），所以 name 与方法名之间允许任意空白
    const used = new RegExp(
      `(^|[^.\\w$])${name}\\s*\\.\\s*(get|post|patch|del|request|ask|isRemote|getSession|ensureSession|refreshSession|updateSession|clearSession|deviceId|loginError|loginErrorText|getOverview|findItem|aiQuota|isVip|vipValidTo|set|take|reset|track|getMine|saveMine|clearMine|testMine)\\s*\\(`,
      'm'
    )
    if (!used.test(code)) continue
    const declared = new RegExp(`(const|let|var)\\s+${name}\\s*=`, 'm').test(code)
    if (!declared) {
      errors.push(`使用了 ${name}.xxx 但没有引入 ${name}（运行时会 ReferenceError）：${rel}`)
    }
  }
}

// 8) 相对 require 必须能解析（分包页面的 ../ 层数最容易写错）
for (const file of jsFiles) {
  const text = fs.readFileSync(file, 'utf8')
  const baseDir = path.dirname(file)
  const re = /require\(\s*['"](\.[^'"]+)['"]\s*\)/g
  let m
  while ((m = re.exec(text))) {
    const target = path.resolve(baseDir, m[1])
    const candidates = [target, target + '.js', target + '.json', path.join(target, 'index.js')]
    if (!candidates.some((item) => fs.existsSync(item))) {
      errors.push(`require 路径无法解析 ${path.relative(ROOT, file)}: ${m[1]}`)
    }
  }
}

// 9) WXSS 选择器：不支持通配符 *（devtools wcsc 会直接编译失败）
for (const file of files.filter((f) => f.endsWith('.wxss'))) {
  const source = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const re = /(^|\})\s*([^{}]+)\{/g
  let m
  while ((m = re.exec(source))) {
    const selector = m[2].replace(/@[^{]+/g, '').trim()
    if (!selector || selector.startsWith('@')) continue
    if (/(^|[\s,>+~])\*($|[\s,>+~])/.test(selector)) {
      errors.push(`WXSS 使用了通配符选择器 ${path.relative(ROOT, file)}: ${selector.slice(0, 60)}`)
    }
  }
}

// 10) 自定义组件属性必须 kebab-case
//     WXML 里写 sealText 会被静默忽略（印章文字不显示），且不报错，必须静态拦住。
const COMPONENT_PROPS = new Map()
for (const [name, comp] of Object.entries(app.usingComponents || {})) {
  const jsFile = path.join(ROOT, comp.replace(/^\//, '')) + '.js'
  if (!fs.existsSync(jsFile)) continue
  const text = fs.readFileSync(jsFile, 'utf8')
  // 从 properties: { 起做花括号配对，兼容单行与多行写法
  const hit = /properties\s*:\s*\{/.exec(text)
  if (!hit) continue
  const start = hit.index + hit[0].length - 1
  let depth = 0
  let end = -1
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1
    else if (text[i] === '}') {
      depth -= 1
      if (depth === 0) {
        end = i
        break
      }
    }
  }
  if (end < 0) continue
  const props = new Set()
  const propRe = /(?:^|[,{])\s*([A-Za-z_$][\w$]*)\s*:/g
  let pm
  while ((pm = propRe.exec(text.slice(start + 1, end)))) props.add(pm[1])
  COMPONENT_PROPS.set(name, props)
}
for (const file of wxmlFiles) {
  const source = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  const tagRe = /<([a-z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g
  let tm
  while ((tm = tagRe.exec(source))) {
    const tag = tm[1]
    const props = COMPONENT_PROPS.get(tag)
    if (!props) continue
    const attrRe = /\s([A-Za-z][\w-]*)\s*=/g
    let am
    while ((am = attrRe.exec(tm[2]))) {
      const attr = am[1]
      if (!/[A-Z]/.test(attr)) continue
      const kebab = attr.replace(/([A-Z])/g, (c) => '-' + c.toLowerCase())
      errors.push(
        `组件 <${tag}> 属性应写 kebab-case：${path.relative(ROOT, file)} 用了「${attr}」，` +
          `应为「${kebab}」（驼峰写法会被静默忽略）`
      )
    }
  }
}

// 11) setData 里用到的顶层字段必须在 data 里声明
//     未声明时页面能跑，但 wxml 绑定拿不到值（滚动定位、空态文案会静默失效），真机才暴露。
const getter = Symbol('getter')
for (const file of jsFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/')
  if (!/\/pages\//.test('/' + rel)) continue
  const text = fs.readFileSync(file, 'utf8')
  const dataMatch = text.match(/\n\s{2}data\s*:\s*\{/)
  if (!dataMatch) continue
  // 从 data: { 起做花括号配对，拿到 data 对象体
  const start = dataMatch.index + dataMatch[0].length - 1
  let depth = 0
  let end = -1
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1
    else if (text[i] === '}') {
      depth -= 1
      if (depth === 0) {
        end = i
        break
      }
    }
  }
  if (end < 0) continue
  const dataBody = text.slice(start + 1, end)
  const declared = new Set()
  // 顶层键才算声明：用一个深度游标扫描，避免把嵌套对象里的键（或被嵌套遮挡的顶层键）算错
  {
    let d = 0
    let lineStart = 0
    let first = true
    while (lineStart <= dataBody.length) {
      let nextNl = dataBody.indexOf('\n', lineStart)
      if (nextNl < 0) nextNl = dataBody.length
      const line = dataBody.slice(lineStart, nextNl)
      if (d === 0) {
        // 行首（或紧跟 { 之后）的标识符或引号键
        const hit = line.match(/^\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$]*))\s*:/)
        if (hit) declared.add(hit[1] || hit[2] || hit[3])
      }
      // 更新深度：这一行处理完后的嵌套层级
      for (const ch of line) {
        if (ch === '{' || ch === '[') d += 1
        else if (ch === '}' || ch === ']') d -= 1
      }
      lineStart = nextNl + 1
      first = false
      if (lineStart > dataBody.length) break
    }
  }

  // 只挑对象字面量形式的 setData({...})，避免把 setData(t) 之类的变量误报
  const callRe = /setData\(\s*\{/g
  let cm
  while ((cm = callRe.exec(text))) {
    const bodyStart = cm.index + cm[0].length - 1
    let d = 0
    let bodyEnd = -1
    for (let i = bodyStart; i < text.length; i += 1) {
      if (text[i] === '{') d += 1
      else if (text[i] === '}') {
        d -= 1
        if (d === 0) {
          bodyEnd = i
          break
        }
      }
    }
    if (bodyEnd < 0) continue
    const body = text.slice(bodyStart + 1, bodyEnd)
    // 顶层键：行首或逗号后，允许 'a.b'、"a" 与 a
    const keyRe = /(?:^|,)\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$]*))\s*:/g
    let km
    while ((km = keyRe.exec(body))) {
      const raw = km[1] || km[2] || km[3]
      const top = String(raw).split(/[.[]/)[0]
      if (!top || top === dataMatch[0].trim()) continue
      // 跳过嵌套对象内部的键：只要它前面还有未闭合的 {
      const before = body.slice(0, km.index)
      const opens = (before.match(/\{/g) || []).length
      const closes = (before.match(/\}/g) || []).length
      if (opens !== closes) continue
      if (!declared.has(top)) {
        errors.push(`setData 使用了未声明字段 ${rel}: 「${top}」不在 data 中，wxml 绑定会拿不到值`)
      }
    }
  }
}

if (warnings.length) warnings.forEach((w) => console.log('WARN', w))
if (errors.length) {
  console.error(`FAILED (${errors.length})`)
  errors.forEach((e) => console.error(' -', e))
  process.exit(1)
}
console.log(`OK: ${jsFiles.length} JS, ${jsonFiles.length} JSON, ${wxmlFiles.length} WXML, ${pages.length} pages`)
