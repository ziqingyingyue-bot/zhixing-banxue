/**
 * 订单与支付编排：
 * 创建（幂等）→ 预支付 → 回调/查单发放 → 关单 → 对账。
 * 关键原则：
 * - 金额只取服务端 products 表，不信任客户端；
 * - 回调必须验签、按 notify_id 去重、按 order_no 行锁；
 * - 发放权益与置 paid 在同一事务，避免「付了钱没权益」。
 */
const crypto = require('crypto')
const db = require('../db')
const config = require('../config')
const { AppError, ERR } = require('../lib/errors')
const { assertTransit } = require('../lib/order-state')
const { randomId } = require('../lib/crypto')
const { createWxPay } = require('../lib/wxpay')
const entitlements = require('./entitlements')

let payClient = null
function wxpay() {
  if (!payClient) payClient = createWxPay(config.pay)
  return payClient
}

function nowStamp() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(
    d.getSeconds()
  )}`
}

function randomOrderNo() {
  return `ZX${nowStamp()}${crypto.randomInt(100000, 999999)}`
}

function paymentParams(order) {
  if (config.pay.mock) {
    return {
      timeStamp: String(Math.floor(Date.now() / 1000)),
      nonceStr: crypto.randomBytes(8).toString('hex'),
      package: `prepay_id=${order.prepay_id || 'mock_prepay'}`,
      signType: 'RSA',
      paySign: 'MOCK_SIGN'
    }
  }
  return wxpay().buildJsapiParams(order.prepay_id, {
    timestamp: Math.floor(Date.now() / 1000),
    nonce: crypto.randomBytes(16).toString('hex')
  })
}

function parseSnapshot(order) {
  return typeof order.product_snapshot === 'string' ? JSON.parse(order.product_snapshot) : order.product_snapshot
}

async function listProducts() {
  return db.query(
    `SELECT id, code, name, description, price_cents, kind, feature, quota_amount, duration_days, badge, sort_order
       FROM products
      WHERE status = 'active'
      ORDER BY sort_order ASC, id ASC`
  )
}

async function getProduct(productId) {
  const product = await db.queryOne("SELECT * FROM products WHERE id = ? AND status = 'active' LIMIT 1", [productId])
  if (!product) throw new AppError('PRODUCT_NOT_FOUND', '商品不存在或已下架', 404)
  return product
}

/** 未成年限额：单笔 + 当日 + 当月（已支付订单累计，分） */
async function assertMinorLimits(conn, openid, amountCents) {
  const [rows] = await conn.execute(
    `SELECT
       COALESCE(SUM(CASE WHEN paid_at >= CURDATE() THEN amount_cents ELSE 0 END), 0) AS today,
       COALESCE(SUM(CASE WHEN paid_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN amount_cents ELSE 0 END), 0) AS month
     FROM orders
      WHERE openid = ? AND status IN ('paid', 'fulfilled', 'refunding')`,
    [openid]
  )
  const today = Number(rows[0].today)
  const month = Number(rows[0].month)
  if (amountCents > config.minor.singleLimit) throw new AppError('MINOR_LIMIT_EXCEEDED', '超出单笔限额', 403)
  if (today + amountCents > config.minor.dailyLimit) throw new AppError('MINOR_LIMIT_EXCEEDED', '超出当日限额', 403)
  if (month + amountCents > config.minor.monthlyLimit) throw new AppError('MINOR_LIMIT_EXCEEDED', '超出当月限额', 403)
}

async function saveMinorConsent(conn, openid, minor) {
  await conn.execute(
    `INSERT INTO minor_consents (openid, guardian_name, guardian_phone_enc, consent_version, agreed_at, status)
     VALUES (?, ?, ?, ?, NOW(), 'active')`,
    [openid, minor.guardianName, minor.guardianPhone ? require('../lib/crypto').encryptPhone(minor.guardianPhone) : null, config.minor.consentVersion]
  )
}

/**
 * 创建订单（幂等）：同一 requestId 重复调用返回同一订单。
 * @param {{user, productId, clientPlatform, requestId, minor}} params
 */
async function createOrder({ user, productId, clientPlatform = 'android', requestId, minor = null }) {
  if (clientPlatform === 'ios') {
    throw new AppError('IOS_BLOCKED', '受平台规则限制，iOS 端暂不提供购买，可在安卓或小程序外的官方渠道了解会员', 403)
  }
  const product = await getProduct(productId)
  const reqId = requestId || randomId('req_')

  const order = await db.tx(async (conn) => {
    const [exists] = await conn.execute('SELECT * FROM orders WHERE request_id = ? AND openid = ? LIMIT 1', [
      reqId,
      user.openid
    ])
    if (exists.length) return { row: exists[0], reused: true }

    if (minor && minor.isMinor) {
      if (!minor.guardianName || !minor.agreed) {
        throw new AppError('MINOR_CONSENT_REQUIRED', '未满 18 周岁需监护人同意', 403)
      }
      await assertMinorLimits(conn, user.openid, product.price_cents)
      await saveMinorConsent(conn, user.openid, minor)
    }

    const snapshot = {
      code: product.code,
      name: product.name,
      kind: product.kind,
      feature: product.feature,
      quotaAmount: product.quota_amount,
      durationDays: product.duration_days,
      priceCents: product.price_cents
    }
    let insertId
    try {
      const [ins] = await conn.execute(
        `INSERT INTO orders
           (order_no, openid, product_id, product_snapshot, amount_cents, status, client_platform, request_id)
         VALUES (?, ?, ?, ?, ?, 'created', ?, ?)`,
        [randomOrderNo(), user.openid, product.id, JSON.stringify(snapshot), product.price_cents, clientPlatform, reqId]
      )
      insertId = ins.insertId
    } catch (err) {
      // 并发重复提交：上面查到「不存在」后另一个请求抢先插入，由 uk_request(openid, request_id) 兜底。
      // 不捕获的话用户会看到 500，而且第一次的订单已经生效，很容易被误判为失败去重复下单。
      if (err && err.code === 'ER_DUP_ENTRY') {
        const [raced] = await conn.execute('SELECT * FROM orders WHERE request_id = ? AND openid = ? LIMIT 1', [
          reqId,
          user.openid
        ])
        if (raced.length) return { row: raced[0], reused: true }
      }
      throw err
    }
    const [rows] = await conn.execute('SELECT * FROM orders WHERE id = ?', [insertId])
    return { row: rows[0], reused: false }
  })

  if (!order.reused) return { order: order.row, payParams: null }
  return { order: order.row, payParams: order.row.prepay_id ? paymentParams(order.row) : null, reused: true }
}

/** 预支付：created→paying，返回 wx.requestPayment 参数 */
async function prepay(order, openid) {
  if (order.openid !== openid) throw new AppError('FORBIDDEN', '无权操作该订单', 403)
  if (!['created', 'paying'].includes(order.status)) throw new AppError('ORDER_STATE_CONFLICT', '订单已支付或已关闭', 409)

  if (config.pay.mock) {
    const prepayId = `mock_prepay_${order.order_no}`
    await db.query("UPDATE orders SET status = 'paying', prepay_id = ? WHERE id = ?", [prepayId, order.id])
    return paymentParams({ ...order, prepay_id: prepayId })
  }

  const result = await wxpay().prepay({
    orderNo: order.order_no,
    description: parseSnapshot(order).name,
    amountCents: order.amount_cents,
    openid
  })
  await db.query("UPDATE orders SET status = 'paying', prepay_id = ? WHERE id = ?", [result.prepay_id, order.id])
  return paymentParams({ ...order, prepay_id: result.prepay_id })
}

/**
 * 支付成功入账（回调 / 主动查单 / mock 支付共用）。
 * @returns {{duplicate?:boolean, orderNo:string}}
 */
async function markPaid({ orderNo, transactionId, amountCents, notifyId, source = 'notify' }) {
  return db.tx(async (conn) => {
    const [rows] = await conn.execute('SELECT * FROM orders WHERE order_no = ? LIMIT 1 FOR UPDATE', [orderNo])
    const order = rows[0]
    if (!order) throw new AppError('ORDER_NOT_FOUND', '订单不存在', 404)

    if (notifyId) {
      try {
        await conn.execute(
          `INSERT INTO payment_notifies (notify_id, order_no, transaction_id, amount_cents, source, processed_at)
           VALUES (?, ?, ?, ?, ?, NOW())`,
          [notifyId, orderNo, transactionId || null, amountCents || 0, source]
        )
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return { duplicate: true, orderNo }
        throw err
      }
    }

    if (['paid', 'fulfilled', 'refunded'].includes(order.status)) {
      return { duplicate: true, orderNo, orderStatus: order.status }
    }
    if (Number(amountCents) !== Number(order.amount_cents)) {
      throw new AppError('PAY_AMOUNT_MISMATCH', '支付金额与订单不一致', 409, { orderNo, amountCents })
    }
    if (order.status === 'closed') {
      // 关单后仍收到成功回调：钱已到账，必须补发权益，避免用户资损
      await conn.execute("UPDATE orders SET status = 'paying' WHERE id = ?", [order.id])
    }
    assertTransit(order.status === 'closed' ? 'paying' : order.status, 'paid')

    await conn.execute(
      "UPDATE orders SET status = 'paid', transaction_id = ?, paid_at = NOW(), updated_at = NOW() WHERE id = ?",
      [transactionId || null, order.id]
    )
    await entitlements.grantOrder(conn, { ...order, status: 'paid' })
    await conn.execute("UPDATE orders SET status = 'fulfilled', fulfilled_at = NOW(), updated_at = NOW() WHERE id = ?", [
      order.id
    ])
    return { paid: true, orderNo, fulfilled: true }
  })
}

async function closeOrder(order) {
  if (!['created', 'paying'].includes(order.status)) return { skipped: true, status: order.status }
  if (!config.pay.mock) {
    await wxpay().close(order.order_no).catch((err) => {
      // 已支付/已关闭时微信返回错误码，查单兜底
      if (!/ORDER_CLOSED|ORDERPAID/.test(String(err.code) + String(err.detail))) throw err
    })
  }
  await db.query("UPDATE orders SET status = 'closed', closed_at = NOW(), updated_at = NOW() WHERE id = ?", [order.id])
  return { closed: true, orderNo: order.order_no }
}

async function queryAndSync(order) {
  if (config.pay.mock) return { tradeState: 'MOCK' }
  const result = await wxpay().query(order.order_no)
  const state = result.trade_state
  if (state === 'SUCCESS') {
    await markPaid({
      orderNo: order.order_no,
      transactionId: result.transaction_id,
      amountCents: result.amount && result.amount.total,
      notifyId: `query_${order.order_no}_${result.transaction_id || ''}`,
      source: 'query'
    })
  } else if (state === 'CLOSED' || state === 'REVOKED') {
    await db.query("UPDATE orders SET status = 'closed', closed_at = NOW() WHERE id = ?", [order.id])
  }
  return { tradeState: state }
}

async function getOrderForUser(orderNo, openid) {
  const order = await db.queryOne('SELECT * FROM orders WHERE order_no = ? AND openid = ? LIMIT 1', [orderNo, openid])
  if (!order) throw new AppError('ORDER_NOT_FOUND', '订单不存在', 404)
  return order
}

async function listOrders(openid, { page = 1, pageSize = 10 } = {}) {
  const size = Math.min(Math.max(Number(pageSize) || 10, 1), 50)
  const offset = (Math.max(Number(page) || 1, 1) - 1) * size
  const rows = await db.query(
    `SELECT order_no, amount_cents, status, client_platform, product_snapshot, paid_at, created_at
       FROM orders WHERE openid = ? ORDER BY id DESC LIMIT ? OFFSET ?`,
    [openid, size, offset]
  )
  const total = await db.queryOne('SELECT COUNT(*) AS c FROM orders WHERE openid = ?', [openid])
  return { items: rows, total: total.c, page: Number(page) || 1, pageSize: size }
}

/** 对账任务：查掉单、关超时单 */
async function reconcile() {
  const pending = await db.query(
    "SELECT * FROM orders WHERE status IN ('created', 'paying') AND created_at < DATE_SUB(NOW(), INTERVAL 5 MINUTE) ORDER BY id ASC LIMIT 100"
  )
  let checked = 0
  let closed = 0
  for (const order of pending) {
    try {
      if (order.status === 'created' && Date.now() - new Date(order.created_at).getTime() > 2 * 3600 * 1000) {
        await closeOrder(order)
        closed += 1
        continue
      }
      await queryAndSync(order)
      checked += 1
    } catch (err) {
      // 单笔失败不阻塞整批，下一轮重试
      // eslint-disable-next-line no-console
      console.error(`[reconcile] ${order.order_no}`, err.code || err.message)
    }
  }
  return { scanned: pending.length, checked, closed }
}

module.exports = {
  listProducts,
  getProduct,
  createOrder,
  prepay,
  markPaid,
  closeOrder,
  queryAndSync,
  getOrderForUser,
  listOrders,
  reconcile,
  paymentParams,
  randomOrderNo
}
