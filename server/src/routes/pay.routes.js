/**
 * 微信支付回调。必须：
 * 1) raw body 验签；
 * 2) 解密 resource；
 * 3) notify_id 去重、订单行锁、金额核对；
 * 4) 权益发放与订单置 paid 同事务。
 * 回调成功返回 200 {"code":"SUCCESS"}，失败返回 5xx 让微信重试。
 */
const express = require('express')
const config = require('../config')
const { createWxPay } = require('../lib/wxpay')
const metrics = require('../lib/metrics')
const alerts = require('../lib/alerts')
const orders = require('../services/orders')
const refunds = require('../services/refunds')

const router = express.Router()

let client = null
function wxpay() {
  if (!client) client = createWxPay(config.pay)
  return client
}

function ack(res) {
  res.status(200).json({ code: 'SUCCESS', message: '成功' })
}
function fail(res, reason) {
  // eslint-disable-next-line no-console
  console.error('[pay-notify] fail:', reason)
  metrics.inc('pay_notify_failed_total')
  alerts.raise('pay_notify_failed', '支付回调处理失败', { reason }).catch(() => {})
  res.status(500).json({ code: 'FAIL', message: '处理失败' })
}

router.post('/notify', express.raw({ type: '*/*' }), async (req, res) => {
  metrics.inc('pay_notify_total')
  const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body || '')
  try {
    if (!wxpay().verifyNotify(req.headers, rawBody)) {
      metrics.inc('pay_notify_rejected_total')
      return res.status(401).json({ code: 'FAIL', message: '签名验证失败' })
    }
    const body = JSON.parse(rawBody)
    const resource = wxpay().decryptResource(body.resource)
    if (resource.trade_state !== 'SUCCESS') return ack(res)

    await orders.markPaid({
      orderNo: resource.out_trade_no,
      transactionId: resource.transaction_id,
      amountCents: resource.amount && resource.amount.total,
      notifyId: body.id,
      source: 'notify'
    })
    return ack(res)
  } catch (err) {
    return fail(res, `${err.code || ''} ${err.message}`)
  }
})

router.post('/refund-notify', express.raw({ type: '*/*' }), async (req, res) => {
  metrics.inc('refund_notify_total')
  const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body || '')
  try {
    if (!wxpay().verifyNotify(req.headers, rawBody)) {
      metrics.inc('pay_notify_rejected_total')
      return res.status(401).json({ code: 'FAIL', message: '签名验证失败' })
    }
    const body = JSON.parse(rawBody)
    const resource = wxpay().decryptResource(body.resource)
    if (resource.refund_status === 'SUCCESS') {
      await refunds.finalizeRefund(resource.out_refund_no, { channelRefundId: resource.refund_id })
    }
    return ack(res)
  } catch (err) {
    return fail(res, `${err.code || ''} ${err.message}`)
  }
})

/**
 * 本地模拟支付成功（仅 PAY_MOCK=1 且非生产）。用于联调回调/发放链路。
 * 生产环境路由不注册，直接 404。
 */
// /api/pay 挂在 express.json() 之前（回调要 raw body），所以这条路要自带 JSON 解析，
// 否则 req.body 为 undefined，mock-pay 读 body 直接抛 TypeError。
router.post('/mock-pay', express.json({ limit: '64kb' }), async (req, res) => {
  const body = req.body || {}
  if (!config.pay.mock || config.isProd) {
    return res.status(404).json({ ok: false, code: 'NOT_FOUND', message: '接口不存在' })
  }
  metrics.inc('pay_mock_total')
  try {
    const { orderNo, amountCents } = body
    const result = await orders.markPaid({
      orderNo,
      transactionId: `mock_txn_${Date.now()}`,
      amountCents,
      notifyId: `mock_${orderNo}_${Date.now()}`,
      source: 'mock'
    })
    res.json({ ok: true, data: result })
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, code: err.code || 'MOCK_PAY_FAILED', message: err.message })
  }
})

module.exports = router
