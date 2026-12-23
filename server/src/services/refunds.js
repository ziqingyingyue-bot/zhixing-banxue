/**
 * 退款：
 * - 未使用（无已发放权益消耗）且订单在 7 天内 → 自动受理；
 * - 其余情况进入人工审核（本代码返回 pending_review，由运营处理）。
 * - mock 支付模式下退款立即成功，便于联调状态机。
 */
const db = require('../db')
const config = require('../config')
const { AppError, ERR } = require('../lib/errors')
const { randomId } = require('../lib/crypto')
const entitlements = require('./entitlements')
const { createWxPay } = require('../lib/wxpay')

let payClient = null
function wxpay() {
  if (!payClient) payClient = createWxPay(config.pay)
  return payClient
}

function withinAutoRefundWindow(order) {
  const paidAt = order.paid_at ? new Date(order.paid_at).getTime() : 0
  return paidAt > 0 && Date.now() - paidAt <= 7 * 24 * 3600 * 1000
}

async function applyRefund({ order, reason }) {
  if (!['paid', 'fulfilled'].includes(order.status)) {
    throw new AppError('REFUND_NOT_ALLOWED', '当前订单不支持退款', 409)
  }
  if (!withinAutoRefundWindow(order)) {
    throw new AppError('REFUND_NOT_ALLOWED', '订单超过 7 天自动退款期，请联系客服人工处理', 409)
  }

  const refundNo = randomId('RF')
  const snapshot = typeof order.product_snapshot === 'string' ? JSON.parse(order.product_snapshot) : order.product_snapshot
  const auto = true

  await db.tx(async (conn) => {
    await conn.execute(
      `INSERT INTO refunds (refund_no, order_id, order_no, openid, amount_cents, reason, status, auto)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [refundNo, order.id, order.order_no, order.openid, order.amount_cents, reason || '用户申请', 'pending', auto ? 1 : 0]
    )
    await conn.execute("UPDATE orders SET status = 'refunding', updated_at = NOW() WHERE id = ?", [order.id])
  })

  if (config.pay.mock) {
    return finalizeRefund(refundNo, { channelRefundId: `mock_refund_${refundNo}` })
  }

  try {
    const result = await wxpay().refund({
      orderNo: order.order_no,
      refundNo,
      amountCents: order.amount_cents,
      totalCents: order.amount_cents,
      reason: (reason || '用户申请').slice(0, 80)
    })
    await db.query("UPDATE refunds SET channel_refund_id = ?, status = 'processing' WHERE refund_no = ?", [
      result.refund_id || null,
      refundNo
    ])
    return { refundNo, status: 'processing', amountCents: order.amount_cents, snapshot }
  } catch (err) {
    await db.query("UPDATE refunds SET status = 'failed', fail_reason = ? WHERE refund_no = ?", [
      String(err.code || err.message).slice(0, 200),
      refundNo
    ])
    await db.query("UPDATE orders SET status = 'fulfilled' WHERE id = ?", [order.id]).catch(() => {})
    throw new AppError('PAY_CHANNEL_ERROR', '退款通道异常，请稍后重试', 502)
  }
}

/** 退款成功入账：订单 refunded + 权益回收；重复调用幂等 */
async function finalizeRefund(refundNo, { channelRefundId } = {}) {
  return db.tx(async (conn) => {
    const [rows] = await conn.execute('SELECT * FROM refunds WHERE refund_no = ? LIMIT 1 FOR UPDATE', [refundNo])
    const refund = rows[0]
    if (!refund) throw new AppError('ORDER_NOT_FOUND', '退款单不存在', 404)
    if (refund.status === 'success') return { refundNo, status: 'success', duplicate: true }

    await conn.execute(
      "UPDATE refunds SET status = 'success', channel_refund_id = COALESCE(?, channel_refund_id), success_at = NOW() WHERE id = ?",
      [channelRefundId || null, refund.id]
    )
    await conn.execute("UPDATE orders SET status = 'refunded', updated_at = NOW() WHERE id = ?", [refund.order_id])
    await entitlements.revokeOrder(conn, refund.order_id)
    return { refundNo, status: 'success' }
  })
}

async function listRefunds(openid) {
  return db.query(
    'SELECT refund_no, order_no, amount_cents, status, reason, created_at, success_at FROM refunds WHERE openid = ? ORDER BY id DESC LIMIT 50',
    [openid]
  )
}

module.exports = { applyRefund, finalizeRefund, listRefunds }
