const red = require('../../services/red')
const format = require('../../utils/format')

function parseDate(dateStr) {
  return new Date(dateStr + 'T00:00:00')
}

Page({
  data: {
    loading: true,
    error: false,
    offline: false,
    card: null,
    dateText: '',
    weekday: '',
    streak: 0,
    total: 0,
    checked: false,
    favorite: false,
    vip: false,
    stamp: false
  },

  onLoad() {
    this.networkHandler = (res) => this.setData({ offline: !res.isConnected })
    wx.onNetworkStatusChange(this.networkHandler)
    wx.getNetworkType({
      success: (res) => this.setData({ offline: res.networkType === 'none' })
    })
  },

  onShow() {
    this.refresh()
  },

  onUnload() {
    if (this.networkHandler) wx.offNetworkStatusChange(this.networkHandler)
    if (this.stampTimer) clearTimeout(this.stampTimer)
  },

  onPullDownRefresh() {
    this.refresh(() => wx.stopPullDownRefresh())
  },

  refresh(done) {
    const card = red.todayCard()
    if (!card) {
      this.setData({ loading: false, error: true, card: null })
      if (done) done()
      return
    }

    red.isVip().then((vip) => {
      const ts = parseDate(card.date)
      this.setData({
        loading: false,
        error: false,
        vip,
        card: {
          id: card.id,
          title: card.title,
          period: card.period,
          summary: card.summary,
          tags: card.tags || [],
          sourceLine: red.sourceText(card.source),
          date: card.date
        },
        dateText: format.shortDate(ts),
        weekday: format.weekday(ts),
        streak: red.streak(),
        total: red.checkinDates().length,
        checked: red.hasChecked(card.date),
        favorite: red.isFavorite(card.id)
      })
      if (done) done()
    })
  },

  onRetry() {
    this.setData({ loading: true, error: false })
    this.refresh()
  },

  onOpenDetail() {
    const card = this.data.card
    if (!card) return
    wx.navigateTo({ url: '/subpkg-diary/pages/detail/detail?id=' + card.id })
  },

  onCheckin() {
    const card = this.data.card
    if (!card) return
    if (this.data.checked) {
      wx.showToast({ title: '今天已经打过卡了', icon: 'none' })
      return
    }
    const result = red.checkIn()
    this.setData({ checked: true, streak: result.streak, total: result.total, stamp: true })
    if (this.stampTimer) clearTimeout(this.stampTimer)
    this.stampTimer = setTimeout(() => this.setData({ stamp: false }), 900)
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
  },

  onToggleFavorite() {
    const card = this.data.card
    if (!card) return
    const added = red.toggleFavorite(card.id)
    this.setData({ favorite: added })
    wx.showToast({ title: added ? '已收藏' : '已取消收藏', icon: 'none' })
  },

  onCalendar() {
    wx.navigateTo({ url: '/subpkg-diary/pages/calendar/calendar' })
  },

  onTopics() {
    wx.navigateTo({ url: '/subpkg-diary/pages/topic/topic' })
  },

  onMine() {
    wx.navigateTo({ url: '/subpkg-diary/pages/mine/mine' })
  },

  onShareAppMessage() {
    const card = this.data.card
    return {
      title: card ? '红色知识日记 · ' + card.title : '行知伴学 · 红色知识日记',
      path: '/pages/diary/index'
    }
  }
})
