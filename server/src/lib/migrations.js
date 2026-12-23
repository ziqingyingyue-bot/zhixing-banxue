/**
 * 迁移计划：文件读取、校验和与差异计算（纯函数，方便单测）。
 * 由 scripts/migrate.js 使用；不直接连数据库。
 */
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

/** 统一换行与 BOM 后再算 sha256，避免 Windows 检出差异被误判为改动 */
function checksum(sql) {
  const normalized = String(sql).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex')
}

/** 读取目录下所有 .sql，按文件名排序，附带版本号与校验和 */
function listMigrations(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((filename) => {
      const sql = fs.readFileSync(path.join(dir, filename), 'utf8')
      return {
        version: filename.slice(0, 3),
        filename,
        sql,
        checksum: checksum(sql)
      }
    })
}

/**
 * 计算执行计划。
 * @param {Array<{version:string,filename:string,checksum:string}>} migrations 已排序的迁移文件
 * @param {Array<{version:string,checksum:string}>} applied schema_migrations 中的已执行记录
 * @returns {{pending:Array, applied:Array, drifted:Array, unknown:Array}}
 *   pending 待执行；applied 已执行且校验和一致；
 *   drifted 已执行但文件被改过；unknown 库里有记录但文件已不存在
 */
function plan(migrations, applied) {
  const rows = new Map((applied || []).map((r) => [String(r.version), String(r.checksum)]))
  const files = new Set(migrations.map((m) => m.version))
  const pending = []
  const done = []
  const drifted = []

  for (const migration of migrations) {
    if (!rows.has(migration.version)) {
      pending.push(migration)
    } else if (rows.get(migration.version) !== migration.checksum) {
      drifted.push({ ...migration, appliedChecksum: rows.get(migration.version) })
    } else {
      done.push(migration)
    }
  }

  const unknown = [...rows.keys()].filter((v) => !files.has(v)).sort()
  return { pending, applied: done, drifted, unknown }
}

/**
 * 基线判定：库里已有业务表、但 schema_migrations 为空，说明是「版本表引入之前就建好的库」。
 * 此时不重跑历史迁移（会重复插入种子数据），只补记录。
 */
function needsBaseline(existingTableCount, appliedCount) {
  return appliedCount === 0 && existingTableCount > 0
}

module.exports = { checksum, listMigrations, plan, needsBaseline }
