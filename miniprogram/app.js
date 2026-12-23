const auth = require('./services/auth')
const track = require('./services/track')

App({
  globalData: {
    networkOnline: true,
    session: null
  },

  onLaunch() {
    this.globalData.networkOnline = true
    track.track('launch')

    // 静默会话：不弹窗、不要求授权
    auth.ensureSession()
      .then(session => { this.globalData.session = session })
      .catch(() => {})

    wx.onNetworkStatusChange(res => {
      this.globalData.networkOnline = res.isConnected
      if (!res.isConnected) track.track('offline')
    })

    // 只记错误摘要，不落正文与用户标识
    if (typeof wx.onError === 'function') {
      wx.onError(message => track.track('js_error', { message: String(message || '').slice(0, 120) }))
    }
    if (typeof wx.onUnhandledRejection === 'function') {
      wx.onUnhandledRejection(res => {
        const reason = res && res.reason
        const message = (reason && (reason.message || reason.errMsg)) || String(reason || 'unknown')
        track.track('promise_rejection', { message: String(message).slice(0, 120) })
      })
    }
  },

  onShow() {},

  onHide() {}
})
