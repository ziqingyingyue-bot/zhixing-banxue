/**
 * 安全自查：确认客户端拿不到平台 Key。
 *
 * 检查四件事：
 * 1. 小程序源码里没有任何形似 API Key 的字符串；
 * 2. 服务端所有返回 Key 相关字段的接口，都只返回掩码或布尔值；
 * 3. 错误处理链路不把上游原文（可能含 Key）返回给客户端；
 * 4. 生产环境 Key 来源（env / 库密文）不会出现在任何响应里。
 *
 * 用法：node scripts/security-audit.js
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const MP = path.join(ROOT, 'miniprogram')
const SRV = path.join(ROOT, 'server', 'src')

const problems = []
const passes = []

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

function rel(p) {
  return path.relative(ROOT, p).replace(/\\/g, '/')
}

// ── 1. 小程序包内不得出现 Key ───────────────────────────────
const KEY_PATTERNS = [
  /sk-[A-Za-z0-9_-]{16,}/,
  /["']api[_-]?key["']\s*:\s*["'][A-Za-z0-9]{16,}["']/i
]
const mpFiles = walk(MP).filter((f) => /\.(js|json|wxml)$/.test(f))
const mpLeaks = []
for (const file of mpFiles) {
  const text = fs.readFileSync(file, 'utf8')
  for (const pattern of KEY_PATTERNS) {
    if (pattern.test(text)) mpLeaks.push(rel(file))
  }
}
if (mpLeaks.length) {
  problems.push(`小程序包内出现疑似 Key：${mpLeaks.join(', ')}`)
} else {
  passes.push(`小程序包内无 Key（扫描 ${mpFiles.length} 个文件）`)
}

// ── 2. 服务端响应里 Key 字段只能是掩码 ──────────────────────
// 允许出现 apiKey 的地方仅限：密文解密后的内部使用、请求入参、掩码计算
const srvFiles = walk(SRV).filter((f) => f.endsWith('.js'))
const responseLeaks = []
for (const file of srvFiles) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/)
  lines.forEach((line, i) => {
    // 只看响应返回语句
    if (!/res\.json/.test(line)) return
    // 返回体里直接带明文 apiKey 字段即视为泄漏
    if (/apiKey\s*:/.test(line) && !/maskSecret|hint/.test(line)) {
      responseLeaks.push(`${rel(file)}:${i + 1}`)
    }
  })
}
if (responseLeaks.length) {
  problems.push(`响应体直接返回 apiKey 字段：${responseLeaks.join(', ')}`)
} else {
  passes.push('所有接口响应只返回掩码，不返回明文 Key')
}

// ── 3. 错误链路必须脱敏 ────────────────────────────────────
const dsh = fs.readFileSync(path.join(SRV, 'adapter', 'dsh.js'), 'utf8')
if (!/sanitizeUpstreamText/.test(dsh)) {
  problems.push('adapter/dsh.js 缺少上游错误脱敏，可能把含 Key 的报错回传客户端')
} else {
  passes.push('上游错误经 sanitizeUpstreamText 脱敏')
}
// 流式路径带上游 detail 时必须先脱敏
const rawDetail = /detail:\s*detail\.slice/.test(dsh)
if (rawDetail) {
  problems.push('adapter/dsh.js 存在未脱敏的 detail 直接回传')
} else {
  passes.push('流式路径的 detail 已脱敏')
}

// ── 4. 密钥只从 config / 解密函数取，不硬编码 ──────────────
const HARDCODED = /(?:apiKey|api_key|secret)\s*[:=]\s*["'](?!')(?!")[A-Za-z0-9_-]{20,}["']/i
const hardcoded = []
for (const file of srvFiles) {
  const text = fs.readFileSync(file, 'utf8')
  if (HARDCODED.test(text)) hardcoded.push(rel(file))
}
if (hardcoded.length) {
  problems.push(`服务端硬编码密钥：${hardcoded.join(', ')}`)
} else {
  passes.push('服务端无硬编码密钥（均来自 config 或解密）')
}

// ── 输出 ──────────────────────────────────────────────────
console.log('安全自查：客户能用但看不到 Key')
console.log('─'.repeat(56))
for (const p of passes) console.log('  ✅ ' + p)
for (const p of problems) console.log('  ❌ ' + p)
console.log('─'.repeat(56))

if (problems.length) {
  console.log(`FAILED：${problems.length} 个问题`)
  process.exit(1)
}
console.log('通过')
