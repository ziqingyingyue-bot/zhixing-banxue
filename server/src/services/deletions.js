/**
 * 注销与数据删除：
 * 申请 → 7 天冷静期（期间登录即撤销）→ 到期清理。
 * 法定留存（订单/支付流水）做匿名化保留，不参与营销与画像。
 */
const db = require('../db')
const config = require('../config')
const { AppError, ERR } = require('../lib/errors')

async function applyDeletion(user) {
  return db.tx(async (conn) => {
    const [existing] = await conn.execute(
      "SELECT id, delete_after FROM account_deletions WHERE openid = ? AND status = 'cooling' LIMIT 1",
      [user.openid]
    )
    if (existing.length) {
      return { deletionId: existing[0].id, deleteAfter: existing[0].delete_after, duplicate: true }
    }
    const [ins] = await conn.execute(
      `INSERT INTO account_deletions (openid, status, delete_after)
       VALUES (?, 'cooling', DATE_ADD(NOW(), INTERVAL ? DAY))`,
      [user.openid, config.deletion.coolingDays]
    )
    await conn.execute("UPDATE users SET status = 'deleting', updated_at = NOW() WHERE id = ?", [user.id])
    const [rows] = await conn.execute('SELECT delete_after FROM account_deletions WHERE id = ?', [ins.insertId])
    return { deletionId: ins.insertId, deleteAfter: rows[0].delete_after, coolingDays: config.deletion.coolingDays }
  })
}

async function cancelDeletion(user) {
  return db.tx(async (conn) => {
    const [rows] = await conn.execute(
      "SELECT id FROM account_deletions WHERE openid = ? AND status = 'cooling' LIMIT 1",
      [user.openid]
    )
    if (!rows.length) return { cancelled: false }
    await conn.execute("UPDATE account_deletions SET status = 'cancelled', cancelled_at = NOW() WHERE id = ?", [
      rows[0].id
    ])
    await conn.execute("UPDATE users SET status = ?, updated_at = NOW() WHERE id = ?", [
      user.formal_at ? 'formal' : 'guest',
      user.id
    ])
    return { cancelled: true }
  })
}

async function deletionStatus(openid) {
  return db.queryOne(
    "SELECT status, delete_after, created_at FROM account_deletions WHERE openid = ? ORDER BY id DESC LIMIT 1",
    [openid]
  )
}

/**
 * 到期清理（定时任务调用）：匿名化用户，清理学习数据。
 * 保留 orders / refunds / payment_notifies 的金额与状态，但移除与人的关联。
 */
async function purgeExpired(limit = 20) {
  const due = await db.query(
    `SELECT ad.openid, u.id AS uid
       FROM account_deletions ad
       JOIN users u ON u.openid = ad.openid
      WHERE ad.status = 'cooling' AND ad.delete_after <= NOW() AND u.status = 'deleting'
      ORDER BY ad.id ASC LIMIT ?`,
    [limit]
  )
  let purged = 0
  for (const item of due) {
    try {
      await db.tx(async (conn) => {
        const tombstone = `deleted_${item.uid}_${Date.now()}`
        const personalTables = ['chat_sessions', 'chat_messages', 'mistakes', 'review_cards', 'bookshelf', 'book_notes', 'card_notes', 'data_export_jobs']
        for (const table of personalTables) {
          try {
            await conn.execute(`DELETE FROM ${table} WHERE openid = ?`, [item.openid])
          } catch (err) {
            if (err.code !== 'ER_NO_SUCH_TABLE') throw err
          }
        }
        await conn.execute('UPDATE orders SET openid = ? WHERE openid = ?', [tombstone, item.openid])
        await conn.execute('UPDATE refunds SET openid = ? WHERE openid = ?', [tombstone, item.openid])
        await conn.execute('UPDATE entitlements SET openid = ? WHERE openid = ?', [tombstone, item.openid])
        await conn.execute('UPDATE quotas SET openid = ? WHERE openid = ?', [tombstone, item.openid])
        await conn.execute('UPDATE quota_ledgers SET openid = ? WHERE openid = ?', [tombstone, item.openid])
        await conn.execute('DELETE FROM auth_tokens WHERE openid = ?', [item.openid])
        await conn.execute('DELETE FROM user_openids WHERE openid = ?', [item.openid])
        await conn.execute(
          `UPDATE users SET openid = ?, unionid = NULL, phone_enc = NULL, phone_hash = NULL, nickname = NULL,
                            avatar_url = NULL, status = 'deleted', deleted_at = NOW() WHERE id = ?`,
          [tombstone, item.uid]
        )
        await conn.execute("UPDATE account_deletions SET status = 'done', done_at = NOW() WHERE openid = ?", [
          item.openid
        ])
      })
      purged += 1
    } catch (err) {
      // openid 属于用户标识，日志里只留可关联的短哈希，不写明文
      const mask = require('crypto').createHash('sha256').update(String(item.openid)).digest('hex').slice(0, 10)
      // eslint-disable-next-line no-console
      console.error(`[purge] openid#${mask}`, err.code || err.message)
    }
  }
  return { due: due.length, purged }
}

module.exports = { applyDeletion, cancelDeletion, deletionStatus, purgeExpired }
