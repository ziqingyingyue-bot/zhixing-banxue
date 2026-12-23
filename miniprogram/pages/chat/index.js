const ai = require('../../services/ai')
const api = require('../../services/api')
const auth = require('../../services/auth')
const quota = require('../../services/quota')
const entitlement = require('../../services/entitlement')
const storage = require('../../services/storage')
const track = require('../../services/track')
const { uid } = require('../../utils/id')
const config = require('../../config')

const STARTER_CHIPS = [
  '这道二次函数题我不会做',
  '帮我看看这个英语时态',
  '物理题读不懂条件'
]

const ERROR_TEXT = {
  NETWORK: '网络不太稳定，回答中断了。可以点「重新回答」再试一次。',
  DOMAIN_BLOCKED: '请求被微信拦截：服务器域名未加入白名单。正式版需在小程序后台配置合法域名（https）。',
  ABORTED: '请求已中断。',
  TIMEOUT: '等得有点久，回答中断了。可以点「重新回答」，或稍后再试。',
  QUOTA_EXCEEDED: '今天的免费额度用完了，明天 0 点恢复。',
  RATE_LIMITED: '发送有点快，歇一秒再试。',
  SERVER: '服务暂时不可用，可以稍后重试。',
  AI_CONTENT_RISK: '内容包含不适宜信息，已停止生成。修改问题后再试。',
  AI_UPSTREAM_ERROR: 'AI 服务暂时不可用，回答已中断。可以稍后重试。',
  AI_TIMEOUT: 'AI 响应超时，回答已中断。可以点「重新回答」。',
  AI_CONTEXT_TOO_LONG: '对话太长了，先开一个新话题再问。',
  AI_FORBIDDEN: '该功能为增值功能，可在「我的」查看会员权益。',
  AI_SCENARIO_NOT_ALLOWED: '该场景暂未开放。',
  AI_NOT_CONFIGURED: 'AI 服务尚未接入：请在「我的 → AI 端点设置」填写 API Key。',
  UNSUPPORTED: '当前微信版本不支持流式输出，请升级微信后重试。',
  DEFAULT: 'AI 暂时不可用，可以稍后重试。'
}

Page({
  data: {
    statusBarHeight: 20,
    navTotal: 88,
    messages: [],
    draft: '',
    sending: false,
    networkOnline: true,
    quota: { remaining: 0, free: config.QUOTA.FREE_DAILY, used: 0, member: false },
    starterChips: STARTER_CHIPS,
    // 图片附件：{ path, imageId, uploading, failed }
    // path 用本地临时路径做预览，imageId 是上传成功后服务端返回的 id
    photo: null,
    // 用 scroll-into-view 定位到底部锚点，避免累加 scrollTop 造成漂移（详见 scrollToBottom）
    scrollInto: '',
    showQuotaModal: false,
    // 非空时整页切到 web-view（见 config.CHAT_WEBVIEW_URL）
    webviewUrl: ''
  },

  onLoad() {
    // 网页模式：问答由内嵌页负责（流式、额度都在那一边），这里不再初始化原生会话
    const webviewUrl = String(config.CHAT_WEBVIEW_URL || '').trim()
    if (webviewUrl) {
      this.webviewMode = true
      const sid = uid('w_')
      this.setData({ webviewUrl: webviewUrl.replace('{sessionId}', encodeURIComponent(sid)) })
      track.track('chat_webview_open', { url: webviewUrl })
      return
    }

    this.sessionId = uid('s_')
    this.stickBottom = true
    this.buffer = ''
    this.phase = ''
    this.aiIndex = -1
    this.flushTimer = null
    this.requestId = ''
    this.userAborted = false

    this.setupNav()
    this.restoreHistory()
    this.refreshQuota()

    this.networkHandler = (res) => {
      this.setData({ networkOnline: !!res.isConnected })
      getApp().globalData.networkOnline = !!res.isConnected
    }
    wx.onNetworkStatusChange(this.networkHandler)
    this.setData({ networkOnline: getApp().globalData.networkOnline !== false })
  },

  onReady() {
    if (this.webviewMode) return
    // 记录可视高度，用于判断是否停留在底部
    wx.createSelectorQuery()
      .select('.chat__scroll')
      .boundingClientRect((rect) => {
        if (rect && rect.height) this.viewportHeight = rect.height
      })
      .exec()
  },

  onShow() {
    if (this.webviewMode) return
    this.refreshQuota()
  },

  onUnload() {
    if (this.webviewMode) return
    this.stopStreaming(true)
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    this.persistHistory()
    if (this.networkHandler && wx.offNetworkStatusChange) {
      wx.offNetworkStatusChange(this.networkHandler)
    }
  },

  // 自定义导航：状态栏 + 胶囊按钮对齐
  setupNav() {
    try {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      const menu = wx.getMenuButtonBoundingClientRect()
      const statusBarHeight = info.statusBarHeight || 20
      const navBarHeight = menu.height + (menu.top - statusBarHeight) * 2
      this.setData({ statusBarHeight, navTotal: statusBarHeight + navBarHeight })
    } catch (e) {
      this.setData({ statusBarHeight: 20, navTotal: 88 })
    }
  },

  restoreHistory() {
    const cached = storage.get(config.HISTORY_KEY, [])
    if (!Array.isArray(cached) || !cached.length) return
    const messages = cached
      .filter((m) => m && m.content)
      .map((m) => ({ ...m, status: 'done', phase: '', error: '', aborted: false }))
    this.setData({ messages })
    wx.nextTick(() => this.scrollToBottom())
  },

  persistHistory() {
    const keep = this.data.messages.filter(
      (m) => m && m.content && m.status !== 'error'
    )
    storage.set(config.HISTORY_KEY, keep.slice(-200))
  },

  refreshQuota() {
    // 真实环境以服务端权益为准；纯离线演示（AI_MOCK=true）才用本地计数。
    // 注意跟 AI_MOCK 而不是 MOCK：AI 走服务端时，额度必须也读服务端，
    // 否则页面显示的数字与实际扣减对不上。
    if (!config.AI_MOCK && auth.isRemote()) {
      entitlement
        .getOverview()
        .then((overview) => {
          const item = entitlement.aiQuota(overview)
          if (!item) return
          this.setData({
            quota: {
              remaining: item.remaining === null ? 9999 : item.remaining,
              free: item.limit || 0,
              used: item.used || 0,
              member: entitlement.isVip(overview)
            }
          })
        })
        .catch(() => {})
      return
    }
    const q = quota.get()
    this.setData({
      quota: {
        remaining: Math.max(0, q.total - q.used),
        free: q.total,
        used: q.used,
        member: false
      }
    })
  },

  onInput(e) {
    this.setData({ draft: e.detail.value })
  },

  onChip(e) {
    this.setData({ draft: e.currentTarget.dataset.text })
  },

  /* ---------- 图片附件 ---------- */

  /**
   * 拍照 / 从相册选图。
   *
   * 流程：选图 → 压缩 → 转 base64 → 上传换 imageId → 预览
   * 为什么先上传再提问：图片独立成一次请求，用户可以重拍、可以先不发送；
   * 同时避免把几百 KB 的 base64 塞进聊天请求体。
   */
  onCamera() {
    if (this.data.sending) {
      wx.showToast({ title: '正在回答，稍后再拍', icon: 'none' })
      return
    }
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['camera', 'album'],
      sizeType: ['compressed'],
      camera: 'back',
      success: (res) => {
        const file = (res.tempFiles || [])[0]
        if (!file || !file.tempFilePath) return
        this.setData({
          photo: { path: file.tempFilePath, imageId: '', uploading: true, failed: false, stage: '准备上传…', hint: '' }
        })
        this.uploadPhoto(file.tempFilePath)
      },
      fail: (err) => {
        // 用户主动取消不提示
        if (String((err && err.errMsg) || '').indexOf('cancel') >= 0) return
        wx.showToast({ title: '打开相机失败', icon: 'none' })
      }
    })
  },

  /**
   * 上传图片。
   *
   * 不用 wx.compressImage：实测它会「既不回调 success 也不回调 fail」，
   * 页面就永远停在「上传中」。chooseMedia 已经用 sizeType: 'compressed'
   * 让微信压过一次，体积通常几百 KB，直接传即可。
   *
   * 每一步都写进 photo.stage，出问题时能看出卡在哪一环，而不是只显示「上传中」。
   */
  uploadPhoto(tempPath) {
    const setStage = (stage) => {
      if (!this.data.photo) return
      this.setData({ 'photo.stage': stage })
    }

    setStage('读取图片…')

    // 读文件与大小检查放到 setTimeout 里，让「读取图片…」先渲染出来
    setTimeout(() => {
      if (!this.data.photo) return
      let base64 = ''
      try {
        base64 = wx.getFileSystemManager().readFileSync(tempPath, 'base64')
      } catch (e) {
        this.markPhotoFailed('读取图片失败，请重拍')
        return
      }
      if (!base64) {
        this.markPhotoFailed('图片内容为空，请重拍')
        return
      }

      const kb = Math.round((base64.length * 3) / 4 / 1024)
      setStage('上传中 ' + kb + 'KB…')

      // 服务端只认 JPEG/PNG/WEBP，按扩展名推断 mime
      const lower = String(tempPath).toLowerCase()
      let mime = 'image/jpeg'
      if (lower.indexOf('.png') >= 0) mime = 'image/png'
      else if (lower.indexOf('.webp') >= 0) mime = 'image/webp'

      api
        .post('/api/images', { image: 'data:' + mime + ';base64,' + base64 }, { timeout: 30000 })
        .then((body) => {
          const data = (body && body.data) || {}
          if (!data.id) {
            this.markPhotoFailed('服务端未返回图片 id')
            return
          }
          // 上传期间用户可能已经删掉图片，别把 imageId 写回去
          if (!this.data.photo) return
          this.setData({
            'photo.imageId': data.id,
            'photo.uploading': false,
            'photo.failed': false,
            'photo.hint': '',
            'photo.stage': '已上传 ' + Math.round((data.bytes || 0) / 1024) + 'KB'
          })
        })
        .catch((err) => {
          // 把真实原因留在预览条上，别只显示「上传中」让用户干等
          const raw = String((err && (err.errMsg || err.message)) || '')
          const status = err && err.statusCode
          let hint = '上传失败，点击重试（' + (status || err.code || '未知') + '）'
          if (status === 401) hint = '登录已失效，请重新进入'
          else if (status === 413) hint = '图片太大（' + kb + 'KB），请重拍'
          else if (/url not in domain list/i.test(raw)) hint = '域名未加白名单'
          else if (/timeout/i.test(raw)) hint = '上传超时，点击重试'
          else if (/exceed|too large|4mb/i.test(raw)) hint = '图片太大，请重拍'
          this.markPhotoFailed(hint)
        })
    }, 16)
  },

  markPhotoFailed(hint) {
    if (!this.data.photo) return
    this.setData({
      'photo.uploading': false,
      'photo.failed': true,
      'photo.hint': hint || '上传失败，点击重试'
    })
  },

  onRemovePhoto() {
    this.setData({ photo: null })
  },

  /** 点「上传失败，点击重试」 */
  onRetryPhoto() {
    const photo = this.data.photo
    if (!photo || !photo.failed) return
    this.setData({ 'photo.uploading': true, 'photo.failed': false })
    this.uploadPhoto(photo.path)
  },

  onKeyboard() {
    if (this.stickBottom) this.scrollToBottom()
  },

  onScroll(e) {
    const { scrollTop, scrollHeight } = e.detail
    const viewport = this.viewportHeight || 0
    this.scrollTop = scrollTop
    if (!viewport) {
      this.stickBottom = true
      return
    }
    this.stickBottom = scrollTop + viewport >= scrollHeight - 80
  },

  onSend() {
    if (this.data.sending) {
      this.stopStreaming(false)
      return
    }

    const text = (this.data.draft || '').trim()
    const photo = this.data.photo
    // 允许「只发图片不发文字」：题干在图里也算有效输入
    if (!text && !photo) return

    if (photo && photo.uploading) {
      wx.showToast({ title: '图片还在上传，稍等一下', icon: 'none' })
      return
    }
    if (photo && (photo.failed || !photo.imageId)) {
      wx.showToast({ title: '图片没上传成功，先重试或删除', icon: 'none' })
      return
    }

    if (!this.data.networkOnline) {
      wx.showToast({ title: '当前网络不可用', icon: 'none' })
      return
    }

    if (config.AI_MOCK) {
      const q = quota.get()
      if (q.remaining <= 0) {
        this.setData({ showQuotaModal: true })
        return
      }
    }

    // 用户消息里记下这张图，历史回看时能看到当时发的是什么
    const userMsg = { id: uid('m_'), role: 'user', status: 'done', content: text, imagePath: photo ? photo.path : '' }
    const aiMsg = {
      id: uid('m_'),
      role: 'ai',
      status: 'streaming',
      content: '',
      phase: '正在理解你的问题…',
      error: '',
      aborted: false
    }

    const messages = this.data.messages.concat([userMsg, aiMsg])
    this.buffer = ''
    this.phase = '正在理解你的问题…'
    this.aiIndex = messages.length - 1
    this.userAborted = false
    this.requestId = ''
    this.stickBottom = true
    this.pendingImageId = photo ? photo.imageId : ''
    track.track('chat_send', { mock: !!config.MOCK, len: text.length, withImage: !!photo })

    this.setData({
      messages,
      draft: '',
      photo: null,
      sending: true
    })
    this.scrollToBottom()

    this.requestAnswer(text)
  },

  requestAnswer(question) {
    const history = this.data.messages
      .filter((m) => m.role === 'user' || (m.role === 'ai' && m.status === 'done'))
      .slice(-config.AI.CONTEXT_TURNS * 2)
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content
      }))

    this.current = ai.ask({
      question,
      sessionId: this.sessionId,
      // 图片 id 只在本次请求用一次，发完即清，避免下一句把旧图再带上
      imageId: this.pendingImageId || '',
      history: history.slice(0, -1),
      onFrame: (frame) => this.onFrame(frame),
      onDone: (meta) => this.onDone(meta),
      onError: (err) => this.onError(err)
    })
    this.pendingImageId = ''
  },

  onFrame(frame) {
    if (!frame || !frame.t) return
    if (frame.t === 'meta') {
      this.requestId = frame.requestId || ''
      return
    }
    if (frame.t === 'phase') {
      this.phase = frame.text || ''
      this.scheduleFlush()
      return
    }
    if (frame.t === 'delta') {
      this.buffer += frame.text || ''
      this.scheduleFlush()
    }
  },

  scheduleFlush() {
    if (this.flushTimer) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null
      this.flush()
    }, config.AI.FLUSH_INTERVAL)
  },

  flush() {
    const idx = this.aiIndex
    if (idx < 0) return
    // 只更新变化的两个字段，不整包重发 messages（长对话时整包传输会明显卡顿）
    const cur = this.data.messages[idx] || {}
    const patch = {}
    if (cur.content !== this.buffer) patch[`messages[${idx}].content`] = this.buffer
    if (cur.phase !== this.phase) patch[`messages[${idx}].phase`] = this.phase
    if (!Object.keys(patch).length) return
    this.setData(patch)
    if (this.stickBottom) this.scrollToBottom()
  },

  onDone() {
    if (this.userAborted) return
    this.finishStreaming('done')
    track.track('chat_done', { mock: !!config.MOCK })
    // 真实请求由服务端扣额度；本地 mock 才在客户端模拟消耗
    if (config.AI_MOCK) {
      quota.consume(1)
      this.refreshQuota()
    }
  },

  onError(err) {
    if (this.userAborted) return
    const code = (err && err.code) || 'DEFAULT'
    track.track('chat_error', { code: code, mock: !!config.MOCK })
    // 优先用本地文案（口语化、含操作指引）；本地没有这个错误码时，
    // 用服务端给的具体说明，避免一律显示「网络不太稳定」而掩盖真实原因
    // （例如 AI_OUTPUT_TRUNCATED：模型思考用完了输出长度）。
    let text = ERROR_TEXT[code] || (err && err.message) || ERROR_TEXT.DEFAULT
    // 网络类错误把原始 errMsg 附在末尾：区分「域名被拦」「超时」「连不上」
    // 只能靠它，否则界面上永远只是一句「网络不太稳定」。
    const raw = String((err && (err.errMsg || err.message)) || '')
    if (raw && (code === 'NETWORK' || code === 'DOMAIN_BLOCKED' || code === 'TIMEOUT')) {
      text += '\n（' + raw.slice(0, 60) + '）'
    }
    const idx = this.aiIndex
    this.flush()
    if (idx >= 0) {
      this.setData({
        [`messages[${idx}].status`]: 'error',
        [`messages[${idx}].error`]: text,
        [`messages[${idx}].phase`]: '',
        sending: false
      })
    } else {
      this.setData({ sending: false })
    }
    this.current = null
  },

  stopStreaming(silent) {
    if (!this.data.sending) return
    this.userAborted = true
    if (this.current && this.current.abort) this.current.abort()
    this.finishStreaming('done', true)
    if (!silent) wx.showToast({ title: '已停止', icon: 'none' })
  },

  finishStreaming(status, aborted) {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    const idx = this.aiIndex
    if (idx >= 0) {
      const patch = {
        [`messages[${idx}].status`]: status,
        [`messages[${idx}].content`]: this.buffer,
        [`messages[${idx}].phase`]: '',
        sending: false
      }
      if (aborted) patch[`messages[${idx}].aborted`] = true
      this.setData(patch)
    } else {
      this.setData({ sending: false })
    }
    this.aiIndex = -1
    this.current = null
    this.persistHistory()
  },

  onRetry(e) {
    const id = e.detail && e.detail.id
    const idx = (this.data.messages || []).findIndex((m) => m.id === id)
    if (idx < 0 || this.data.sending) return

    const questionMsg = this.data.messages[idx - 1]
    if (!questionMsg || questionMsg.role !== 'user') {
      wx.showToast({ title: '找不到原问题', icon: 'none' })
      return
    }

    const messages = this.data.messages.slice()
    messages[idx] = {
      ...messages[idx],
      status: 'streaming',
      content: '',
      error: '',
      aborted: false,
      phase: '正在重新组织讲解…'
    }
    this.buffer = ''
    this.phase = '正在重新组织讲解…'
    this.aiIndex = idx
    this.userAborted = false
    this.stickBottom = true
    this.setData({ messages, sending: true })
    this.scrollToBottom()
    this.requestAnswer(questionMsg.content)
  },

  /**
   * 滚到底部锚点。
   * 早先的实现是 `scrollTop += 9999` 累加，但 scroll-top 超过实际可滚范围后会被忽略，
   * 累加值越滚越大且永不回落，导致「跟随到底」失效甚至视口卡死。
   * 改用 scroll-into-view 指向内容末尾的锚点，每次定位都是绝对值，不会漂移。
   */
  scrollToBottom() {
    // 先清空再设值：同一锚点连续赋值不会触发滚动，必须先置空
    this.setData({ scrollInto: '' }, () => {
      this.setData({ scrollInto: 'chat-anchor' })
    })
  },

  onQuotaClose() {
    this.setData({ showQuotaModal: false })
  },

  onOpenMember() {
    wx.showToast({
      title: '会员与支付将在正式账号接入后开放',
      icon: 'none',
      duration: 2200
    })
  },

  onShareAppMessage() {
    return {
      title: '行知伴学 · 不会的题，先说说卡在哪儿',
      path: '/pages/chat/index'
    }
  }
})
