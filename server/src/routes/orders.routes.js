/**
 * 订单接口：创建（幂等）、列表、详情、主动查单、退款申请。
 * iOS 端在创建接口直接拒绝；商品接口已不返回价格。
 */
const express = require('express')
const config = require('../config')
const { asyncHandler } = require('../middleware/error')
const { auth } = require('../middleware/auth')
const { limiter } = require('../middleware/rate-limit')
const { AppError, ERR } = require('../lib/errors')
const orders = require('../services/orders')
const refunds = require('../services/refunds')

const router = express.Router()

function platformOf(req) {
  const raw = req.headers['x-client-platform'] || (req.body && req.body.clientPlatform) || 'android'
  const value = String(raw).toLowerCase()
  return value === 'ios' ? 'ios' : value === 'android' ? 'android' : 'devtools'
}

function serializeOrder(order) {
  const snapshot = typeof order.product_snapshot === 'string' ? JSON.parse(order.product_snapshot) : order.product_snapshot
  return {
    orderNo: order.order_no,
    amountCents: order.amount_cents,
    status: order.status,
    clientPlatform: order.client_platform,
    product: snapshot,
    prepayId: order.prepay_id || null,
    transactionId: order.transaction_id || null,
    paidAt: order.paid_at || null,
    createdAt: order.created_at
  }
}

const createLimit = limiter({
  windowMs: 60 * 1000,
  max: 10,
  scope: 'order-create',
  keyOf: (req) => `${req.ip}:${req.openid || ''}`
})

router.post(
  '/',
  auth,
  createLimit,
  asyncHandler(async (req, res) => {
    const platform = platformOf(req)
    if (platform === 'ios') {
      throw new AppError(
        ERR.IOS_BLOCKED,
        '受平台规则限制，iOS 端暂不提供购买，可在安卓端或官方渠道了解会员',
        403
      )
    }
    const { productId, requestId, minor } = req.body || {}
    if (!productId) throw new AppError('INVALID_PARAM', '缺少商品 ID', 400)

    const result = await orders.createOrder({
      user: req.user,
      productId,
      clientPlatform: platform,
      requestId,
      minor: minor || null
    })
    let payParams = result.payParams
    if (!payParams) payParams = await orders.prepay(result.order, req.openid)

    res.status(201).json({
      ok: true,
      data: { order: serializeOrder(result.order), payParams, reused: !!result.reused }
    })
  })
)

router.get(
  '/',
  auth,
  asyncHandler(async (req, res) => {
    const data = await orders.listOrders(req.openid, {
      page: req.query.page,
      pageSize: req.query.pageSize
    })
    res.json({
      ok: true,
      data: {
        items: data.items.map(serializeOrder),
        total: data.total,
        page: data.page,
        pageSize: data.pageSize
      }
    })
  })
)

router.get(
  '/:orderNo',
  auth,
  asyncHandler(async (req, res) => {
    const order = await orders.getOrderForUser(req.params.orderNo, req.openid)
    res.json({ ok: true, data: { order: serializeOrder(order) } })
  })
)

/** 主动查单：客户端支付回调丢失时兜底，同步微信侧状态 */
router.get(
  '/:orderNo/query',
  auth,
  asyncHandler(async (req, res) => {
    const order = await orders.getOrderForUser(req.params.orderNo, req.openid)
    const result = await orders.queryAndSync(order)
    const fresh = await orders.getOrderForUser(req.params.orderNo, req.openid)
    res.json({ ok: true, data: { tradeState: result.tradeState, order: serializeOrder(fresh) } })
  })
)

router.post(
  '/:orderNo/refund',
  auth,
  asyncHandler(async (req, res) => {
    const order = await orders.getOrderForUser(req.params.orderNo, req.openid)
    const result = await refunds.applyRefund({ order, reason: (req.body && req.body.reason) || '用户申请' })
    const fresh = await orders.getOrderForUser(req.params.orderNo, req.openid)
    res.json({ ok: true, data: { refund: result, order: serializeOrder(fresh) } })
  })
)

module.exports = { router, serializeOrder, platformOf }
