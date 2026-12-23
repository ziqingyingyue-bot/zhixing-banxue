/**
 * 支付：商品、下单、调起微信支付、查单、订单列表、退款。
 * 金额全部为分；价格以服务端 products 为准，客户端不硬编码。
 */
const config = require('../config')
const api = require('./api')
const auth = require('./auth')
const uid = require('../utils/id')
const platform = require('../utils/platform')

const STATUS_TEXT = {
  created: '待支付',
  paying: '支付中',
  paid: '已支付',
  fulfilled: '已生效',
  refunding: '退款中',
  refunded: '已退款',
  closed: '已关闭',
  failed: '支付失败'
}

function requireRemote() {
  if (auth.isRemote()) return null
  const err = new Error('未连接服务端，暂时无法购买')
  err.code = 'OFFLINE'
  return err
}

function requestPayment(payParams) {
  return new Promise((resolve, reject) => {
    wx.requestPayment({
      timeStamp: payParams.timeStamp,
      nonceStr: payParams.nonceStr,
      package: payParams.package,
      signType: payParams.signType || 'RSA',
      paySign: payParams.paySign,
      success: resolve,
      fail(err) {
        const e = new Error((err && err.errMsg) || '支付未完成')
        e.code = /cancel/.test(e.message) ? 'PAY_CANCEL' : 'PAY_FAIL'
        reject(e)
      }
    })
  })
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 支付成功后主动查单 6 次（回调可能有延迟） */
async function waitPaid(orderNo) {
  for (let i = 0; i < 6; i++) {
    const body = await api.get(`/api/orders/${orderNo}/query`)
    const state = body.data && body.data.tradeState
    if (state === 'SUCCESS') return body.data
    await delay(800)
  }
  return { tradeState: 'NOTPAY' }
}

async function listProducts() {
  if (!auth.isRemote()) return { items: [], iosBlocked: false, remote: false }
  const body = await api.get('/api/products')
  return Object.assign({ remote: true }, body.data)
}

async function createOrder({ productId, minor }) {
  const body = await api.post('/api/orders', {
    productId,
    requestId: uid.uid('ord_'),
    clientPlatform: platform.current(),
    minor: minor || null
  })
  return body.data
}

async function mockPay(order, amountCents) {
  return api.post('/api/pay/mock-pay', { orderNo: order.orderNo, amountCents })
}

/**
 * 完整购买流程：下单 → 微信支付（或本地模拟）→ 查单。
 * 返回 { orderNo, mock, tradeState }
 */
async function purchase({ productId, minor }) {
  const err = requireRemote()
  if (err) throw err

  const created = await createOrder({ productId, minor })
  const order = created.order
  const payParams = created.payParams || {}

  if (payParams.paySign === 'MOCK_SIGN') {
    await mockPay(order, order.amountCents)
    return { orderNo: order.orderNo, mock: true, tradeState: 'SUCCESS' }
  }

  await requestPayment(payParams)
  const result = await waitPaid(order.orderNo)
  return { orderNo: order.orderNo, mock: false, tradeState: result.tradeState }
}

function listOrders(params) {
  return api.get('/api/orders', params || {}).then((body) => body.data)
}

function queryOrder(orderNo) {
  return api.get(`/api/orders/${orderNo}/query`).then((body) => body.data)
}

function refund(orderNo, reason) {
  return api.post(`/api/orders/${orderNo}/refund`, { reason: reason || '用户申请退款' }).then((body) => body.data)
}

module.exports = {
  STATUS_TEXT,
  listProducts,
  createOrder,
  purchase,
  listOrders,
  queryOrder,
  refund,
  platform: platform.current
}
