/**
 * 商品与权益矩阵（公开接口，价格以服务端为准）。
 * iOS 不返回可购买商品，仅返回说明，避免出现支付入口。
 */
const express = require('express')
const { asyncHandler } = require('../middleware/error')
const { matrix } = require('../lib/features')
const orders = require('../services/orders')

const router = express.Router()

function isIOS(req) {
  return String(req.headers['x-client-platform'] || '').toLowerCase() === 'ios'
}

/**
 * 商品序列化：数据库列是 snake_case，对客户端统一用 camelCase。
 *
 * 原先直接把 listProducts() 的行原样返回，字段是 price_cents / quota_amount，
 * 而小程序按 priceCents / quotaAmount 读取，导致会员页价格显示成 NaN。
 * 对外契约统一为驼峰，与订单接口（serializeOrder）保持一致。
 */
function serializeProduct(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    priceCents: Number(row.price_cents),
    kind: row.kind,
    feature: row.feature,
    quotaAmount: Number(row.quota_amount),
    durationDays: Number(row.duration_days),
    badge: row.badge,
    sortOrder: Number(row.sort_order)
  }
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    if (isIOS(req)) {
      return res.json({
        ok: true,
        data: {
          items: [],
          iosBlocked: true,
          message: '受平台规则限制，iOS 端暂不提供购买，可在安卓端或官方渠道了解会员'
        }
      })
    }
    const rows = await orders.listProducts()
    res.json({ ok: true, data: { items: rows.map(serializeProduct), iosBlocked: false } })
  })
)

router.get('/features', (req, res) => {
  res.json({ ok: true, data: { features: matrix() } })
})

module.exports = router
