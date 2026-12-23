/**
 * 运行平台判断。iOS 端隐藏支付入口（微信虚拟支付规则）。
 */
function current() {
  try {
    const info = typeof wx.getDeviceInfo === 'function' ? wx.getDeviceInfo() : wx.getSystemInfoSync()
    const platform = String((info && info.platform) || '').toLowerCase()
    if (platform === 'ios') return 'ios'
    if (platform === 'android') return 'android'
    return 'devtools'
  } catch (_) {
    return 'devtools'
  }
}

function isIOS() {
  return current() === 'ios'
}

module.exports = { current, isIOS }
