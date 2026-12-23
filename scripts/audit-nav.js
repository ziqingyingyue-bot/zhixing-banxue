/**
 * 导航与组件路径审计（只读）。
 * 检查：navigateTo/redirectTo 是否指向未注册页面、是否误跳 tabBar 页；
 *      switchTab 是否指向非 tabBar 页；usingComponents 路径是否存在。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..', 'miniprogram')
const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'))

const routes = new Set(app.pages || [])
for (const sub of app.subPackages || []) {
  for (const p of sub.pages || []) routes.add(`${sub.root}/${p}`)
}
const tabs = new Set((app.tabBar && app.tabBar.list || []).map((t) => t.pagePath))

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]
  )
}

const problems = []
const files = walk(ROOT)

for (const file of files.filter((f) => f.endsWith('.js'))) {
  const src = fs.readFileSync(file, 'utf8')
  const re = /(navigateTo|redirectTo|switchTab|reLaunch)\s*\(\s*\{[^}]*?url:\s*['"`]([^'"`?$]+)/gs
  for (const m of src.matchAll(re)) {
    const method = m[1]
    const url = m[2].replace(/^\//, '')
    if (!url || url.includes('${')) continue
    const rel = path.relative(ROOT, file)
    if (!routes.has(url)) problems.push(`${rel}: ${method} -> 未注册路由 ${url}`)
    if ((method === 'navigateTo' || method === 'redirectTo') && tabs.has(url)) {
      problems.push(`${rel}: ${method} -> tabBar 页 ${url} 必须用 switchTab`)
    }
    if (method === 'switchTab' && !tabs.has(url)) {
      problems.push(`${rel}: switchTab -> 非 tabBar 页 ${url}`)
    }
  }
}

for (const file of files.filter((f) => f.endsWith('.json'))) {
  let json
  try {
    json = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (_) {
    continue
  }
  const using = json.usingComponents || {}
  for (const [name, p] of Object.entries(using)) {
    let target
    if (p.startsWith('/')) target = path.join(ROOT, p.slice(1))
    else if (p.startsWith('.')) target = path.resolve(path.dirname(file), p)
    else continue
    const ok = ['.js', '.json', '.wxml'].some((ext) => fs.existsSync(target + ext)) || fs.existsSync(target)
    if (!ok) problems.push(`${path.relative(ROOT, file)}: 组件 ${name} 路径不存在 ${p}`)
  }
}

if (problems.length) {
  console.log(`FAIL ${problems.length}`)
  for (const p of problems) console.log('-', p)
  process.exit(1)
}
console.log(`OK 路由 ${routes.size}、组件路径、tabBar ${tabs.size}`)
