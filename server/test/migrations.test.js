/**
 * 迁移计划单测：校验和归一化、差异分类、基线判定。
 * 只测纯函数，不连数据库（实库行为由 scripts/migrate.js --status 与 check-db.js 覆盖）。
 */
const test = require('node:test')
const assert = require('node:assert')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { checksum, listMigrations, plan, needsBaseline } = require('../src/lib/migrations')

test('校验和忽略 BOM 与 CRLF 差异', () => {
  const lf = 'CREATE TABLE a (id INT);\n'
  const crlf = lf.replace(/\n/g, '\r\n')
  assert.strictEqual(checksum('\uFEFF' + lf), checksum(lf))
  assert.strictEqual(checksum(crlf), checksum(lf))
})

test('校验和能识别内容改动', () => {
  assert.notStrictEqual(checksum('CREATE TABLE a (id INT);'), checksum('CREATE TABLE a (id BIGINT);'))
})

test('计划：未执行的是 pending，校验和一致的是 applied', () => {
  const migrations = [
    { version: '001', filename: '001_a.sql', checksum: 'aaa' },
    { version: '002', filename: '002_b.sql', checksum: 'bbb' }
  ]
  const result = plan(migrations, [{ version: '001', checksum: 'aaa' }])
  assert.deepStrictEqual(result.pending.map((m) => m.version), ['002'])
  assert.deepStrictEqual(result.applied.map((m) => m.version), ['001'])
  assert.deepStrictEqual(result.drifted, [])
})

test('计划：文件被改过进 drifted，并带上库里记录的校验和', () => {
  const migrations = [{ version: '001', filename: '001_a.sql', checksum: 'new-hash' }]
  const result = plan(migrations, [{ version: '001', checksum: 'old-hash' }])
  assert.strictEqual(result.pending.length, 0)
  assert.strictEqual(result.drifted.length, 1)
  assert.strictEqual(result.drifted[0].appliedChecksum, 'old-hash')
})

test('计划：库里有记录但文件已删除进 unknown', () => {
  const result = plan([], [{ version: '099', checksum: 'x' }])
  assert.deepStrictEqual(result.unknown, ['099'])
})

test('计划：空输入安全', () => {
  const result = plan([], [])
  assert.deepStrictEqual(result, { pending: [], applied: [], drifted: [], unknown: [] })
})

test('基线：只有「库有表且版本表为空」才需要', () => {
  assert.strictEqual(needsBaseline(42, 0), true)
  assert.strictEqual(needsBaseline(0, 0), false) // 全新建库：正常执行
  assert.strictEqual(needsBaseline(42, 12), false) // 已有版本表：正常比对
})

test('listMigrations 按文件名排序并带版本号', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zx-mig-'))
  try {
    fs.writeFileSync(path.join(dir, '002_b.sql'), 'SELECT 2;')
    fs.writeFileSync(path.join(dir, '001_a.sql'), 'SELECT 1;')
    fs.writeFileSync(path.join(dir, 'notes.md'), 'ignore me')
    const list = listMigrations(dir)
    assert.deepStrictEqual(list.map((m) => m.version), ['001', '002'])
    assert.strictEqual(list[0].filename, '001_a.sql')
    assert.strictEqual(list[1].checksum, checksum('SELECT 2;'))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
