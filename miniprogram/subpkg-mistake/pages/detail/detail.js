const mistake = require('../../../services/mistake')

Page({
  data: {
    id: '',
    detail: null,
    loading: true,
    analyzing: false,
    degraded: false,
    errorMsg: '',
    masteryLevel: 0,
    masteryOptions: [
      { level: 0, label: '还没懂' },
      { level: 1, label: '有点懂' },
      { level: 2, label: '掌握了' }
    ]
  },

  onLoad(options) {
    this.setData({ id: (options && options.id) || '' })
    this.load()
  },

  load() {
    const detail = mistake.get(this.data.id)
    if (!detail) {
      this.setData({ loading: false })
      return
    }
    this.setData({
      detail,
      loading: false,
      degraded: detail.status === 'failed',
      masteryLevel: this.levelOf(detail.mastery)
    })
    // 首次进入或上次解析中断时自动补一次
    if (!detail.analysis || detail.status === 'analyzing') this.runAnalyze()
  },

  levelOf(mastery) {
    if ((mastery || 0) >= 0.8) return 2
    if ((mastery || 0) >= 0.4) return 1
    return 0
  },

  runAnalyze() {
    if (this.data.analyzing) return
    this.setData({ analyzing: true, errorMsg: '' })
    mistake
      .analyze(this.data.id)
      .then((detail) => {
        if (!detail) {
          this.setData({ analyzing: false, errorMsg: '解析结果读取失败，请返回重进' })
          return
        }
        this.setData({
          detail,
          analyzing: false,
          degraded: detail.status === 'failed',
          masteryLevel: this.levelOf(detail.mastery)
        })
      })
      .catch((err) => {
        this.setData({
          analyzing: false,
          errorMsg: (err && err.message) || '解析生成失败，请重试'
        })
      })
  },

  onRetry() {
    this.runAnalyze()
  },

  onMastery(e) {
    const level = Number(e.currentTarget.dataset.level)
    const detail = mistake.setMastery(this.data.id, level)
    if (!detail) return
    this.setData({ detail, masteryLevel: level })
    wx.showToast({
      title: level === 2 ? '已掌握，7 天后安排复习' : '已记录，明天再复习一次',
      icon: 'none'
    })
  },

  onAddReview() {
    const detail = mistake.addReview(this.data.id)
    if (!detail) return
    this.setData({ detail })
    wx.showToast({ title: '已加入微复习', icon: 'none' })
  },

  onPractice() {
    wx.navigateTo({ url: '/subpkg-mistake/pages/practice/practice?mode=review' })
  },

  onDelete() {
    wx.showModal({
      title: '删除这道错题？',
      content: '删除后不可恢复，已同步的记录也会一并删除。',
      confirmText: '删除',
      confirmColor: '#A32B22',
      success: (res) => {
        if (!res.confirm) return
        mistake.remove(this.data.id)
        wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/mistake/index' }) })
      }
    })
  },

  onBack() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/mistake/index' }) })
  }
})
