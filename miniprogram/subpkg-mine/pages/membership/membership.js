const payment = require('../../../services/payment')
const entitlement = require('../../../services/entitlement')
const account = require('../../../services/account')
const auth = require('../../../services/auth')

Page({
  data: {
    ios: false,
    remote: false,
    loading: true,
    iosBlocked: false,
    products: [],
    orders: [],
    selectedId: '',
    isMinor: false,
    guardianName: '',
    guardianPhone: '',
    guardianAgreed: false,
    paying: false,
    vipText: '',
    activeProduct: null,
    selectedProduct: null
  },

  onLoad() {
    this.setData({ ios: payment.platform() === 'ios' })
    this.load()
  },

  onShow() {
    if (!this.data.loading) this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  load() {
    return Promise.all([
      entitlement.getOverview().catch(() => ({ items: [], vipValidTo: null })),
      payment.listProducts().catch(() => ({ items: [], iosBlocked: false, remote: false })),
      auth.isRemote() ? payment.listOrders().catch(() => ({ items: [] })) : Promise.resolve({ items: [] })
    ])
      .then(([overview, products, orders]) => {
        const vipValidTo = entitlement.vipValidTo(overview)
        const productsView = (products.items || []).map((item) => ({
          id: item.id,
          name: item.name,
          desc: item.desc,
          priceText: (item.priceCents / 100).toFixed(2),
          badge: item.badge || '',
          kindText: item.kind === 'pack' ? `${item.quotaAmount} 次` : `${item.durationDays} 天`
        }))
        const ordersView = (orders.items || []).map((order) => ({
          orderNo: order.orderNo,
          status: order.status,
          statusText: payment.STATUS_TEXT[order.status] || order.status,
          amountText: (order.amountCents / 100).toFixed(2),
          productName: (order.product && order.product.name) || '会员商品',
          createdAt: String(order.createdAt || '').slice(0, 10),
          refundable: (order.status === 'paid' || order.status === 'fulfilled') && this.withinRefund(order),
          paid: order.status === 'paid' || order.status === 'fulfilled'
        }))
        const selectedId = productsView.some((p) => p.id === this.data.selectedId) ? this.data.selectedId : ''
        const selectedProduct = productsView.find((p) => p.id === selectedId) || null
        this.setData({
          loading: false,
          remote: !!(products && products.remote),
          iosBlocked: !!(products && products.iosBlocked),
          products: productsView,
          orders: ordersView,
          vipText: vipValidTo ? `会员有效期至 ${String(vipValidTo).slice(0, 10)}` : '当前为免费版',
          selectedId,
          selectedProduct
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  withinRefund(order) {
    const created = new Date(String(order.createdAt).replace(/-/g, '/')).getTime()
    if (!created) return true
    return Date.now() - created < 7 * 24 * 3600 * 1000
  },

  pickProduct(id) {
    return (this.data.products || []).find((p) => p.id === id) || null
  },

  onSelect(e) {
    const id = e.currentTarget.dataset.id
    const next = this.data.selectedId === id ? '' : id
    this.setData({ selectedId: next, selectedProduct: this.pickProduct(next) })
  },

  onToggleMinor() {
    this.setData({ isMinor: !this.data.isMinor })
  },

  onGuardianName(e) {
    this.setData({ guardianName: e.detail.value })
  },

  onGuardianPhone(e) {
    this.setData({ guardianPhone: e.detail.value })
  },

  onGuardianAgree(e) {
    this.setData({ guardianAgreed: e.detail.value.length > 0 })
  },

  minorPayload() {
    if (!this.data.isMinor) return null
    return {
      isMinor: true,
      guardianName: this.data.guardianName.trim(),
      guardianPhone: this.data.guardianPhone.trim(),
      guardianAgreed: this.data.guardianAgreed
    }
  },

  canPay() {
    if (!this.data.selectedId || this.data.paying || !this.data.remote || this.data.iosBlocked) return false
    if (!this.data.isMinor) return true
    const m = this.minorPayload()
    return !!(m.guardianName && /^1[3-9]\d{9}$/.test(m.guardianPhone) && m.guardianAgreed)
  },

  onPay() {
    if (!this.canPay()) {
      if (this.data.isMinor && !this.data.guardianAgreed) {
        wx.showToast({ title: '请监护人先阅读并同意', icon: 'none' })
      } else if (this.data.isMinor) {
        wx.showToast({ title: '请填写监护人信息', icon: 'none' })
      } else {
        wx.showToast({ title: '请先选择套餐', icon: 'none' })
      }
      return
    }
    if (this.data.ios) {
      wx.showToast({ title: 'iOS 端暂不提供购买', icon: 'none' })
      return
    }

    this.setData({ paying: true })
    payment
      .purchase({ productId: this.data.selectedId, minor: this.minorPayload() })
      .then((result) => {
        const title = result.mock ? '模拟支付成功' : '支付成功'
        wx.showToast({ title, icon: 'success' })
        this.setData({ paying: false })
        setTimeout(() => this.load(), 600)
      })
      .catch((err) => {
        this.setData({ paying: false })
        if (err.code === 'PAY_CANCEL') {
          wx.showToast({ title: '已取消支付', icon: 'none' })
          return
        }
        if (err.code === 'IOS_BLOCKED') {
          wx.showToast({ title: 'iOS 端暂不提供购买', icon: 'none' })
          return
        }
        wx.showToast({ title: err.message || '支付失败，请稍后再试', icon: 'none' })
      })
  },

  onQuery(e) {
    const orderNo = e.currentTarget.dataset.no
    payment
      .queryOrder(orderNo)
      .then((data) => {
        wx.showToast({ title: data.tradeState === 'SUCCESS' ? '支付已确认' : '暂未查询到支付结果', icon: 'none' })
        this.load()
      })
      .catch(() => wx.showToast({ title: '查询失败', icon: 'none' }))
  },

  onRefund(e) {
    const orderNo = e.currentTarget.dataset.no
    wx.showModal({
      title: '申请退款',
      content: '未使用的权益支持 7 天内退款，确认后原路退回。客服可在「我的」页联系。',
      confirmText: '申请退款',
      success: (res) => {
        if (!res.confirm) return
        wx.showLoading({ title: '处理中', mask: true })
        payment
          .refund(orderNo)
          .then((data) => {
            wx.hideLoading()
            wx.showToast({ title: data.status === 'refunded' ? '已退款' : '退款申请已提交', icon: 'none' })
            this.load()
          })
          .catch((err) => {
            wx.hideLoading()
            wx.showToast({ title: err.message || '退款失败', icon: 'none' })
          })
      }
    })
  },

  onContact() {
    wx.showModal({
      title: '联系客服',
      content: '请在小程序后台「客服」或官方渠道留言，附订单号可加快处理。',
      showCancel: false
    })
  }
})
