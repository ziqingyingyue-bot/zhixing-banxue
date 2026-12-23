/**
 * 迁移静态校验（本机没有 MySQL 时的替代手段）。
 * 1) 迁移文件编号连续；
 * 2) 每条语句能被 MySQL 方言解析；
 * 3) 期望的表都创建了、ALTER 的目标表存在；
 * 4) 服务端代码实际查询的关键列都在建表语句里。
 * 用法：node scripts/check-migrations.js
 */
const fs = require('fs')
const path = require('path')
const { Parser } = require('node-sql-parser')

const DIR = path.join(__dirname, '..', 'migrations')
const parser = new Parser()

// 表/列期望抽到 expected-schema.js，与 check-db.js（连真实库）共用同一份清单
const { EXPECTED_TABLES, REQUIRED_COLUMNS } = require('./expected-schema')

const errors = []
const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()
const numbers = files.map((f) => f.slice(0, 3))
numbers.forEach((n, i) => {
  const expected = String(i + 1).padStart(3, '0')
  if (n !== expected) errors.push(`编号不连续：第 ${i + 1} 个文件是 ${n}，期望 ${expected}`)
})

let statements = 0
const created = new Set()
const altered = new Set()
const addedColumns = {}
const allSql = []

function stripLeadingComments(sql) {
  return sql
    .split('\n')
    .filter((line) => !/^\s*--/.test(line))
    .join('\n')
    .trim()
}

for (const file of files) {
  const raw = fs.readFileSync(path.join(DIR, file), 'utf8')
  allSql.push(raw)
  const body = raw.replace(/SET NAMES\s+\w+;/gi, '').replace(/\r\n/g, '\n')
  const list = body.split(';').map(stripLeadingComments).filter(Boolean)
  for (const sql of list) {
    statements += 1
    try {
      parser.astify(sql, { database: 'MySQL' })
    } catch (err) {
      errors.push(`${file} 解析失败：${err.message}\n  ${sql.slice(0, 120).replace(/\s+/g, ' ')}`)
      continue
    }
    const create = sql.match(/CREATE TABLE(?:\s+IF NOT EXISTS)?\s+`?(\w+)`?/i)
    if (create) created.add(create[1])
    const alter = sql.match(/ALTER TABLE\s+`?(\w+)`?/i)
    if (alter) {
      altered.add(alter[1])
      const columns = [...sql.matchAll(/ADD\s+COLUMN\s+`?(\w+)`?/gi)].map((m) => m[1])
      addedColumns[alter[1]] = (addedColumns[alter[1]] || []).concat(columns)
    }
  }
}

for (const [file, tables] of Object.entries(EXPECTED_TABLES)) {
  for (const table of tables) {
    if (!created.has(table)) errors.push(`缺少建表：${table}（应在 ${file}）`)
  }
}

for (const table of altered) {
  if (!created.has(table)) errors.push(`ALTER 目标表未创建：${table}`)
}

const joined = allSql.join('\n')
function tableSql(table) {
  const m = joined.match(new RegExp(`CREATE TABLE(?:\\s+IF NOT EXISTS)?\\s+\`?${table}\`?\\s*\\(([\\s\\S]*?)\\)\\s*ENGINE`, 'i'))
  return m ? m[1] : ''
}
for (const [table, columns] of Object.entries(REQUIRED_COLUMNS)) {
  const sql = tableSql(table)
  if (!sql) {
    errors.push(`找不到建表语句，无法核对列：${table}`)
    continue
  }
  for (const column of columns) {
    if (addedColumns[table] && addedColumns[table].includes(column)) continue
    if (!new RegExp(`(^|\\s)\`?${column}\`?\\s+[A-Z]`, 'm').test(sql)) {
      errors.push(`表 ${table} 缺少代码依赖的列：${column}`)
    }
  }
}

if (errors.length) {
  console.error(`FAIL ${errors.length} 个问题：`)
  for (const err of errors) console.error(' - ' + err)
  process.exit(1)
}

console.log(`OK migrations=${files.length} statements=${statements} tables=${created.size}`)
// 范围按实际文件数生成，新增迁移后无需再手改这句文案
const first = files.length ? files[0].slice(0, 3) : '000'
const last = files.length ? files[files.length - 1].slice(0, 3) : '000'
console.log(`   ${first}-${last} 连续，表/列与 services 查询一致（静态校验，未连接真实 MySQL）`)
