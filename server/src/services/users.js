/**
 * 用户域：静默身份、token 签发、手机号绑定、账号合并。
 *
 * 设计要点：
 * - users.openid 是「主 openid」（首次登录的 openid）；多端 openid 映射在 user_openids。
 * - 静默登录按 user_openids 查人，换机/换微信号后仍能命中同一用户。
 * - 绑定手机号时，若该手机号已属于另一个正式账号，则把当前访客数据合并过去（而不是报错）。
 */
const db = require('../db')
const config = require('../config')
const { sign } = require('../lib/jwt')
const { randomId, hashToken, encryptPhone, hashPhone, maskPhone } = require('../lib/crypto')
const { AppError, ERR } = require('../lib/errors')

const USER_FIELDS =
  'id, openid, unionid, role, status, nickname, avatar_url, phone_enc, formal_at, created_at, last_active_at'

function publicUser(user) {
  if (!user) return null
  const { phone_enc: phoneEnc, ...rest } = user
  return {
    ...rest,
    phone: maskPhone(decryptSafe(phoneEnc)),
    isFormal: user.status === 'formal'
  }
}

function decryptSafe(phoneEnc) {
  if (!phoneEnc) return ''
  try {
    const { decryptPhone } = require('../lib/crypto')
    return decryptPhone(phoneEnc)
  } catch (_) {
    return ''
  }
}

async function findById(id) {
  return db.queryOne(`SELECT ${USER_FIELDS} FROM users WHERE id = ? LIMIT 1`, [id])
}

async function findByOpenid(openid) {
  return db.queryOne(
    `SELECT u.${USER_FIELDS.split(', ').join(', u.')}
       FROM users u
       JOIN user_openids uo ON uo.user_id = u.id
      WHERE uo.openid = ?
      LIMIT 1`,
    [openid]
  )
}

/** 静默登录：无感建号/取号；冷静期内登录自动撤销注销 */
async function silentLogin({ openid, unionid, deviceId, ip, userAgent }) {
  const user = await db.tx(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT u.${USER_FIELDS.split(', ').join(', u.')}
         FROM users u JOIN user_openids uo ON uo.user_id = u.id
        WHERE uo.openid = ? LIMIT 1`,
      [openid]
    )
    let current = rows[0]
    if (!current) {
      const [ins] = await conn.execute(
        'INSERT INTO users (openid, unionid, role, status, last_active_at) VALUES (?, ?, ?, ?, NOW())',
        [openid, unionid || null, 'user', 'guest']
      )
      const [created] = await conn.execute(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [ins.insertId])
      current = created[0]
    } else if (current.status === 'deleted') {
      throw new AppError('ACCOUNT_DELETED', '账号已注销，无法继续使用原账号', 403)
    }

    // 冷静期内重新登录 = 撤销注销
    const [cooling] = await conn.execute(
      "SELECT id FROM account_deletions WHERE openid = ? AND status = 'cooling' LIMIT 1",
      [openid]
    )
    if (cooling.length) {
      await conn.execute("UPDATE account_deletions SET status = 'cancelled', cancelled_at = NOW() WHERE id = ?", [
        cooling[0].id
      ])
      const nextStatus = current.formal_at ? 'formal' : 'guest'
      await conn.execute('UPDATE users SET status = ? WHERE id = ?', [nextStatus, current.id])
      current.status = nextStatus
    }

    await conn.execute(
      `INSERT INTO user_openids (openid, user_id, unionid, last_seen_at)
       VALUES (?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), last_seen_at = NOW()`,
      [openid, current.id, unionid || null]
    )
    await conn.execute(
      'UPDATE users SET last_active_at = NOW(), unionid = COALESCE(unionid, ?) WHERE id = ?',
      [unionid || null, current.id]
    )
    return current
  })

  const token = await issueToken(user, { deviceId, ip, userAgent })
  return { token, expiresIn: config.jwt.ttl, user: publicUser(user) }
}

/** 签发 HS256 token 并登记 jti，支持单条吊销 */
async function issueToken(user, { deviceId, ip } = {}) {
  const jti = randomId('jti_')
  const token = sign({ uid: user.id, role: user.role, jti }, config.jwt.secret, config.jwt.ttl)
  await db.query(
    `INSERT INTO auth_tokens (token_hash, openid, jti, device_id, ip, expires_at)
     VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [hashToken(token), user.openid, jti, deviceId || null, ip || null, config.jwt.ttl]
  )
  return token
}

async function revokeTokens(conn, openid) {
  await conn.execute('UPDATE auth_tokens SET revoked_at = NOW() WHERE openid = ? AND revoked_at IS NULL', [openid])
}

/**
 * 绑定手机号（已通过 getPhoneNumber 或短信验证码验证）。
 * 若手机号属于其他账号：把当前用户数据合并到对方账号，返回对方用户。
 */
async function bindPhone(user, phone) {
  const phoneHash = hashPhone(phone)
  let target = user
  let merged = false

  await db.tx(async (conn) => {
    const [others] = await conn.execute(
      `SELECT ${USER_FIELDS} FROM users WHERE phone_hash = ? AND id <> ? AND status NOT IN ('deleted') LIMIT 1`,
      [phoneHash, user.id]
    )
    if (others.length) {
      target = others[0]
      if (target.status === 'deleting') {
        throw new AppError('ACCOUNT_DELETING', '该手机号账号正在注销中，请稍后再试', 409)
      }
      await mergeUsers(conn, user, target)
      merged = true
    } else {
      await conn.execute(
        `UPDATE users
            SET phone_enc = ?, phone_hash = ?, status = 'formal',
                formal_at = COALESCE(formal_at, NOW()), updated_at = NOW()
          WHERE id = ?`,
        [encryptPhone(phone), phoneHash, user.id]
      )
      const [rows] = await conn.execute(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [user.id])
      target = rows[0]
    }
    await conn.execute("UPDATE user_openids SET last_seen_at = NOW() WHERE user_id = ?", [target.id])
  })

  return { user: target, merged }
}

/**
 * 合并账号：source → target。
 * 表之间存在历史差异，单表失败（表不存在/字段不匹配）只告警，不阻断主流程。
 */
async function mergeUsers(conn, source, target) {
  const OPENID_TABLES = [
    'chat_sessions',
    'chat_messages',
    'mistakes',
    'review_cards',
    'card_notes',
    'bookshelf',
    'book_notes',
    'orders',
    'entitlements',
    'quota_ledgers',
    'data_export_jobs',
    'account_deletions'
  ]
  for (const table of OPENID_TABLES) {
    try {
      await conn.execute(`UPDATE ${table} SET openid = ? WHERE openid = ?`, [target.openid, source.openid])
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn(`[mergeUsers] skip ${table}: ${err.code || err.message}`)
    }
  }

  try {
    await conn.execute('UPDATE user_openids SET user_id = ? WHERE user_id = ?', [target.id, source.id])
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(`[mergeUsers] skip user_openids: ${err.code || err.message}`)
  }

  // 额度行有 (openid, feature, period) 唯一键，合并时需要累加而不是改 openid
  try {
    await conn.execute(
      `INSERT INTO quotas (openid, feature, period_type, period_key, total, used, reserved)
       SELECT ?, feature, period_type, period_key, total, used, reserved FROM quotas WHERE openid = ?
       ON DUPLICATE KEY UPDATE
         total = GREATEST(total, VALUES(total)),
         used = GREATEST(used, VALUES(used)),
         reserved = GREATEST(reserved, VALUES(reserved))`,
      [target.openid, source.openid]
    )
    await conn.execute('DELETE FROM quotas WHERE openid = ?', [source.openid])
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(`[mergeUsers] skip quotas: ${err.code || err.message}`)
  }

  // 同步快照按 (openid, resource, record_id) 唯一，逐条 LWW 合并后删除源记录
  try {
    await conn.execute(
      `INSERT INTO user_sync_items (openid, resource, record_id, payload, deleted, client_updated_at)
       SELECT ?, resource, record_id, payload, deleted, client_updated_at
         FROM user_sync_items WHERE openid = ?
       ON DUPLICATE KEY UPDATE
         payload = IF(VALUES(client_updated_at) > client_updated_at, VALUES(payload), payload),
         deleted = IF(VALUES(client_updated_at) > client_updated_at, VALUES(deleted), deleted),
         client_updated_at = GREATEST(client_updated_at, VALUES(client_updated_at)),
         server_updated_at = CURRENT_TIMESTAMP(3)`,
      [target.openid, source.openid]
    )
    await conn.execute('DELETE FROM user_sync_items WHERE openid = ?', [source.openid])
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(`[mergeUsers] skip user_sync_items: ${err.code || err.message}`)
  }

  // 邀请关系：邀请人归到目标账号；若目标已被邀请则保留目标原关系
  try {
    await conn.execute('UPDATE invite_relations SET inviter_openid = ? WHERE inviter_openid = ?', [target.openid, source.openid])
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(`[mergeUsers] skip invite inviter: ${err.code || err.message}`)
  }
  try {
    await conn.execute('UPDATE invite_relations SET invitee_openid = ? WHERE invitee_openid = ?', [target.openid, source.openid])
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(`[mergeUsers] skip invite invitee: ${err.code || err.message}`)
  }
  try {
    await conn.execute('DELETE FROM invite_codes WHERE openid = ?', [source.openid])
  } catch (_) {
    /* 可选表 */
  }

  try {
    await conn.execute('UPDATE minor_consents SET openid = ? WHERE openid = ?', [target.openid, source.openid])
  } catch (_) {
    /* 可选表 */
  }

  // 吊销双方旧 token，强制重新登录
  await revokeTokens(conn, source.openid)
  await revokeTokens(conn, target.openid)

  // 源账号匿名化，释放 openid 唯一键
  await conn.execute(
    `UPDATE users
        SET openid = ?, unionid = NULL, phone_enc = NULL, phone_hash = NULL,
            nickname = NULL, avatar_url = NULL, status = 'deleted', deleted_at = NOW()
      WHERE id = ?`,
    [`deleted_${source.id}`, source.id]
  )
}

/** 导出学习记录（接口层负责组装 JSON） */
async function exportData(openid) {
  const [mistakes, orders, chatCount, entitlements] = await Promise.all([
    db.query('SELECT id, subject, stem, mastery, created_at FROM mistakes WHERE openid = ? ORDER BY id DESC', [openid]),
    db.query('SELECT order_no, amount_cents, status, created_at FROM orders WHERE openid = ? ORDER BY id DESC', [openid]),
    db.queryOne('SELECT COUNT(*) AS c FROM chat_messages WHERE openid = ?', [openid]),
    db.query('SELECT kind, feature, total, used, valid_to, status FROM entitlements WHERE openid = ?', [openid])
  ])
  return {
    exportedAt: new Date().toISOString(),
    mistakes,
    orders,
    chatMessages: chatCount ? chatCount.c : 0,
    entitlements
  }
}

module.exports = {
  findById,
  findByOpenid,
  silentLogin,
  issueToken,
  bindPhone,
  mergeUsers,
  exportData,
  publicUser,
  revokeTokens
}
