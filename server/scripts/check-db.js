#!/usr/bin/env node
/**
 * 实库校验：连真实 MySQL，核对迁移执行结果（静态校验 check-migrations 的补充）。
 * 检查项：
 *   1) 数据库可连接、库存在；
 *   2) expected-schema 里的 42 张表全部存在，且没有多余表；
 *   3) 代码依赖的列都在 information_schema 里；
 *   4) 所有表/列都是 utf8mb4（防 latin1 混入导致中文写入报错）；
 *   5) 商品表有种子数据（迁移 003 自带 INSERT）。
 * 用法：node scripts/check-db.js   （连接参数与 src/config.js 同源：server/.env 或环境变量）
 */
const mysql = require('mysql2/promise')
const path = require('path')
const config = require('../src/config')
const { listMigrations } = require('../src/lib/migrations')
const { EXPECTED_TABLES, REQUIRED_COLUMNS, EXPECTED_TABLE_COUNT } = require('./expected-schema')

// 基础设施表：由迁移执行器自己创建，不属于业务表，不计入 42 张的对账
const SYSTEM_TABLES = new Set(['schema_migrations'])
// 磁盘上的迁移文件数，用于核对版本表是否漏记
const EXPECTED_MIGRATION_COUNT = listMigrations(path.join(__dirname, '..', 'migrations')).length

const errors = []

async function main() {
  let conn
  try {
    conn = await mysql.createConnection({ ...config.db, charset: 'utf8mb4' })
  } catch (err) {
    console.error(`FAIL 连接数据库失败（${config.db.host}:${config.db.port}/${config.db.database}）：${err.code || err.message}`)
    console.error('     先确认 MySQL 已启动，且 server/.env 的 DB_* 配置正确。')
    process.exit(1)
  }

  try {
    const [ver] = await conn.query('SELECT VERSION() AS v, @@character_set_server AS cs, @@collation_server AS co')
    const [tables] = await conn.query(
      'SELECT TABLE_NAME AS name, TABLE_COLLATION AS coll FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?',
      [config.db.database]
    )
    const [columns] = await conn.query(
      'SELECT TABLE_NAME AS tbl, COLUMN_NAME AS col, CHARACTER_SET_NAME AS cs FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ?',
      [config.db.database]
    )

    const tableMap = new Map(tables.map((t) => [t.name, t]))
    const colMap = new Map()
    for (const c of columns) {
      if (!colMap.has(c.tbl)) colMap.set(c.tbl, new Set())
      colMap.get(c.tbl).add(c.col)
    }

    const expected = new Set(Object.values(EXPECTED_TABLES).flat())
    const business = tables.filter((t) => !SYSTEM_TABLES.has(t.name))

    // 1) 表是否齐全
    const missing = [...expected].filter((t) => !tableMap.has(t))
    if (missing.length) errors.push(`缺少表：${missing.join(', ')}`)
    const extra = business.map((t) => t.name).filter((t) => !expected.has(t))
    if (extra.length) errors.push(`出现未登记的表（migrations 之外新建？）：${extra.join(', ')}`)
    if (business.length !== EXPECTED_TABLE_COUNT) {
      errors.push(`业务表数量 ${business.length}，期望 ${EXPECTED_TABLE_COUNT}`)
    }

    // 1.1) 版本表：存在时核对已应用条数与文件数一致
    let appliedCount = 0
    if (tableMap.has('schema_migrations')) {
      const [rows] = await conn.query('SELECT COUNT(*) AS n FROM schema_migrations')
      appliedCount = Number(rows[0].n)
      if (appliedCount !== EXPECTED_MIGRATION_COUNT) {
        errors.push(`schema_migrations 已应用 ${appliedCount} 条，期望 ${EXPECTED_MIGRATION_COUNT} 条`)
      }
    } else {
      errors.push('缺少 schema_migrations 版本表：请用 scripts/migrate.js 重跑迁移')
    }

    // 2) 代码依赖的列是否存在
    for (const [table, cols] of Object.entries(REQUIRED_COLUMNS)) {
      const have = colMap.get(table)
      if (!have) {
        errors.push(`表 ${table} 不存在，无法核对列`)
        continue
      }
      const lack = cols.filter((c) => !have.has(c))
      if (lack.length) errors.push(`表 ${table} 缺少代码依赖的列：${lack.join(', ')}`)
    }

    // 3) 字符集：表与列都必须是 utf8mb4
    const badTables = tables.filter((t) => !String(t.coll || '').startsWith('utf8mb4')).map((t) => t.name)
    if (badTables.length) errors.push(`非 utf8mb4 的表：${badTables.join(', ')}`)
    const badCols = columns.filter((c) => c.cs && c.cs !== 'utf8mb4').map((c) => `${c.tbl}.${c.col}(${c.cs})`)
    if (badCols.length) errors.push(`非 utf8mb4 的列：${badCols.slice(0, 10).join(', ')}`)

    // 4) 种子数据：商品必须有，否则下单接口会 404
    const [prodRows] = await conn.query('SELECT COUNT(*) AS n FROM products')
    if (!prodRows[0].n) errors.push('products 表为空：迁移 003 的种子商品未写入')

    if (errors.length) {
      console.error(`FAIL ${errors.length} 个问题：`)
      for (const err of errors) console.error(' - ' + err)
      process.exitCode = 1
    } else {
      // 列数只统计业务表，保持与 expected-schema 的口径一致（436 列）
      const colTotal = columns.filter((c) => !SYSTEM_TABLES.has(c.tbl)).length
      console.log(
        `OK MySQL ${ver[0].v} tables=${business.length}+1 columns=${colTotal} products=${prodRows[0].n} ` +
          `migrations=${appliedCount} charset=${ver[0].cs}/${ver[0].co}`
      )
      console.log(`   库 ${config.db.database} 与 expected-schema 一致（实库校验；+1 为 schema_migrations）`)
    }
  } finally {
    await conn.end()
  }
}

main().catch((err) => {
  console.error('[check-db] 未预期错误：', err.message)
  process.exit(1)
})
