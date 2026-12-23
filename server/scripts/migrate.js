#!/usr/bin/env node
/**
 * 迁移执行器（带版本表）。
 *
 * 行为：
 *   1) 确保存在 schema_migrations（version 主键 + 文件校验和 + 耗时）；
 *   2) 已执行且校验和一致的迁移跳过，只跑未执行的；
 *   3) 文件被改动过（校验和不一致）默认报错退出，可用 --allow-drift 强制继续；
 *   4) 老库（已有 42 张业务表但没有版本表）自动做基线：只补记录、不重跑，
 *      避免 003 的种子商品被二次插入；
 *   5) --status 只打印计划不执行。
 *
 * 注意：MySQL 的 DDL 隐式提交，单条迁移失败无法回滚，请先备份再在生产执行。
 *
 * 用法：
 *   node scripts/migrate.js              # 执行
 *   node scripts/migrate.js --status     # 只看计划
 *   node scripts/migrate.js --baseline   # 强制把现有库标为已应用（不执行 SQL）
 *   node scripts/migrate.js --allow-drift
 */
const path = require('path')
const mysql = require('mysql2/promise')
const config = require('../src/config')
const { listMigrations, plan, needsBaseline } = require('../src/lib/migrations')
const { EXPECTED_TABLE_COUNT } = require('./expected-schema')

const DIR = path.resolve(__dirname, '..', 'migrations')

const CREATE_TABLE = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version     VARCHAR(32)  NOT NULL COMMENT '迁移编号，如 001',
  filename    VARCHAR(128) NOT NULL COMMENT '文件名，便于人工核对',
  checksum    CHAR(64)     NOT NULL COMMENT '迁移文件的 sha256（已归一化换行）',
  applied_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  duration_ms INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='迁移版本表：由 scripts/migrate.js 维护'`

const args = process.argv.slice(2)
const flags = {
  status: args.includes('--status'),
  baseline: args.includes('--baseline'),
  allowDrift: args.includes('--allow-drift'),
  help: args.includes('--help') || args.includes('-h')
}

if (flags.help) {
  console.log('用法：node scripts/migrate.js [--status] [--baseline] [--allow-drift]')
  process.exit(0)
}

async function appliedRows(conn) {
  const [rows] = await conn.query('SELECT version, filename, checksum FROM schema_migrations ORDER BY version')
  return rows
}

async function businessTableCount(conn) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS n FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME <> 'schema_migrations'`,
    [config.db.database]
  )
  return Number(rows[0].n)
}

async function record(conn, migration, durationMs) {
  await conn.query(
    'INSERT INTO schema_migrations (version, filename, checksum, duration_ms) VALUES (?, ?, ?, ?)',
    [migration.version, migration.filename, migration.checksum, durationMs]
  )
}

async function main() {
  const migrations = listMigrations(DIR)
  if (!migrations.length) {
    console.log('[migrate] 没有可执行的迁移文件')
    return 0
  }

  const conn = await mysql.createConnection({ ...config.db, multipleStatements: true })
  try {
    await conn.query(CREATE_TABLE)

    let applied = await appliedRows(conn)
    const tableCount = await businessTableCount(conn)
    const baseline = flags.baseline || needsBaseline(tableCount, applied.length)

    if (baseline && applied.length === 0 && tableCount > 0 && !flags.baseline) {
      if (tableCount !== EXPECTED_TABLE_COUNT) {
        console.error(`[migrate] 拒绝对现有库做基线：已有 ${tableCount} 张业务表，期望 ${EXPECTED_TABLE_COUNT} 张。`)
        console.error('         库可能是半迁移状态，请人工核对后加 --baseline 强制执行。')
        return 1
      }
    }

    // --status 必须只读：老库只提示怎么做，不写版本表
    if (flags.status && applied.length === 0 && tableCount > 0) {
      console.log(`[migrate] 老库：已有 ${tableCount} 张业务表，但没有 schema_migrations`)
      console.log('         执行 node scripts/migrate.js 会自动做基线（只补记录、不重跑 SQL）')
      return 0
    }

    if (baseline && applied.length === 0) {
      console.log(`[migrate] 检测到已有 ${tableCount} 张业务表但没有版本表，做基线：只补记录、不重跑`)
      for (const migration of migrations) await record(conn, migration, 0)
      applied = await appliedRows(conn)
    }

    const { pending, applied: done, drifted, unknown } = plan(migrations, applied)

    if (unknown.length) {
      console.warn(`[migrate] 警告：版本表里有文件已不存在：${unknown.join(', ')}`)
    }

    const driftRefused = drifted.length > 0 && !flags.allowDrift
    const driftMessage = () => {
      console.error(`[migrate] 失败：以下迁移执行后被修改过（校验和不一致）：${drifted.map((d) => d.filename).join(', ')}`)
      console.error('         已执行的迁移应当只读；确需重写请新建迁移文件，或加 --allow-drift 忽略。')
    }

    if (flags.status) {
      console.log(`[migrate] 共 ${migrations.length} 个迁移：已应用 ${done.length}，待执行 ${pending.length}`)
      for (const m of done) console.log(`  ✓ ${m.filename}`)
      for (const m of pending) console.log(`  · ${m.filename}（待执行）`)
      for (const m of drifted) console.log(`  ! ${m.filename}（校验和不一致）`)
      // --status 只汇报，不因「有未执行」而失败；校验和漂移才算异常
      if (driftRefused) {
        driftMessage()
        return 1
      }
      return 0
    }

    if (driftRefused) {
      driftMessage()
      return 1
    }
    if (drifted.length) {
      console.warn(`[migrate] 警告：忽略校验和不一致（--allow-drift）：${drifted.map((d) => d.filename).join(', ')}`)
    }

    if (!pending.length) {
      console.log(`[migrate] 没有待执行的迁移（已应用 ${done.length} 个）`)
      return 0
    }

    for (const migration of pending) {
      process.stdout.write(`[migrate] ${migration.filename} ... `)
      const startedAt = process.hrtime.bigint()
      try {
        await conn.query(migration.sql)
      } catch (err) {
        console.log('failed')
        console.error(`[migrate] ${migration.filename} 执行失败：${err.message}`)
        console.error('         MySQL 的 DDL 隐式提交，已执行部分不会回滚，请人工核对后重跑。')
        return 1
      }
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6
      await record(conn, migration, Math.round(durationMs))
      console.log(`ok (${durationMs.toFixed(0)}ms)`)
    }

    const total = (await appliedRows(conn)).length
    console.log(`[migrate] 完成：本次执行 ${pending.length} 个，版本表累计 ${total} 个`)
    return 0
  } finally {
    await conn.end()
  }
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error('[migrate] failed:', err.message)
    process.exit(1)
  })
