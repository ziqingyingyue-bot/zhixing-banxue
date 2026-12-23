/**
 * MySQL 连接池与事务封装。
 * 业务层只拿 conn 执行 SQL，禁止在事务中做外部 HTTP 调用（回调发放除外，需先落库再调外部）。
 */
const mysql = require('mysql2/promise')
const config = require('./config')

let pool = null

function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      ...config.db,
      waitForConnections: true,
      queueLimit: 0,
      timezone: '+08:00',
      decimalNumbers: true
    })
  }
  return pool
}

async function query(sql, params = []) {
  const [rows] = await getPool().execute(sql, params)
  return rows
}

async function queryOne(sql, params = []) {
  const rows = await query(sql, params)
  return rows[0] || null
}

/** 事务封装：fn(conn) 抛错自动回滚 */
async function tx(fn) {
  const conn = await getPool().getConnection()
  try {
    await conn.beginTransaction()
    const result = await fn(conn)
    await conn.commit()
    return result
  } catch (err) {
    try {
      await conn.rollback()
    } catch (_) {
      /* 回滚失败不覆盖原始错误 */
    }
    throw err
  } finally {
    conn.release()
  }
}

async function close() {
  if (pool) {
    await pool.end()
    pool = null
  }
}

module.exports = { getPool, query, queryOne, tx, close }
