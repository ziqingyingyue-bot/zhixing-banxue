/**
 * 网页版答疑：整页 web-view。
 * 地址来源优先级：页面参数 ?url=（需 encodeURIComponent） > config.WEB_CHAT_URL。
 * 只接受 http/https；不合法时显示说明，不发起任何加载。
 * 注意：真机需要在「小程序后台 → 开发管理 → 业务域名」配置该域名（必须 https）；
 *      开发者工具里勾「不校验合法域名」可先联调 http 地址。
 */
const config = require('../../config')
const track = require('../../services/track')

function safeUrl(raw) {
  if (!raw) return ''
  let url = String(raw).trim()
  try {
    url = decodeURIComponent(url)
  } catch (e) {
    // 参数没有编码时直接使用原值
  }
  if (!/^https?:\/\//i.test(url)) return ''
  return url
}

Page({
  data: {
    url: '',
    error: ''
  },

  onLoad(query) {
    const fromQuery = safeUrl(query && query.url)
    const fromConfig = safeUrl(config.WEB_CHAT_URL)
    const url = fromQuery || fromConfig
    if (!url) {
      this.setData({ error: '没有配置网页地址（config.WEB_CHAT_URL 为空），或地址不是 http/https。' })
      return
    }
    this.setData({ url })
    track.track('webchat_open', { url })
  },

  onShareAppMessage() {
    return {
      title: '行知伴学 · 网页版答疑',
      path: '/pages/webchat/index'
    }
  }
})
