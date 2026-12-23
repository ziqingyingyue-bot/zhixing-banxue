const red = require('../../../services/red')
const auth = require('../../../services/auth')
const format = require('../../../utils/format')

Page({
  data: {
    tab: 'notes',
    stats: { checkins: 0, streak: 0, favorites: 0, notes: 0, cardsRead: 0 },
    notes: [],
    favorites: [],
    vip: false,
    formal: false,
    reportShow: false,
    report: null,
    lockShow: false
  },

  onShow() {
    this.load()
  },

  load() {
    const session = auth.getSession()
    red.isVip().then((vip) => {
      const notes = red.noteList().map((item) => ({
        cardId: item.cardId,
        title: item.card.title,
        date: item.card.date,
        excerpt: item.text.length > 60 ? item.text.slice(0, 60) + '…' : item.text,
        updatedAt: format.shortDate(item.updatedAt),
        synced: item.synced
      }))
      const favorites = red.favoriteCards().map((card) => ({
        id: card.id,
        title: card.title,
        date: card.date,
        summary: card.summary
      }))
      this.setData({
        vip,
        formal: !!(session && session.formal),
        stats: red.stats(),
        notes,
        favorites
      })
    })
  },

  onSwitchTab(e) {
    const tab = e.currentTarget.dataset.tab
    if (tab === this.data.tab) return
    this.setData({ tab })
  },

  onOpenNote(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: '/subpkg-diary/pages/note/note?id=' + id })
  },

  onOpenCard(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: '/subpkg-diary/pages/detail/detail?id=' + id })
  },

  onOpenCalendar() {
    wx.navigateTo({ url: '/subpkg-diary/pages/calendar/calendar' })
  },

  onOpenTopics() {
    wx.navigateTo({ url: '/subpkg-diary/pages/topic/topic' })
  },

  onOpenReport() {
    if (!this.data.vip) {
      this.setData({ lockShow: true })
      return
    }
    const report = red.report()
    this.setData({
      report: Object.assign({}, report, {
        updatedText: format.shortDate(report.updatedAt)
      }),
      reportShow: true
    })
  },

  onCloseReport() {
    this.setData({ reportShow: false })
  },

  onCloseLock() {
    this.setData({ lockShow: false })
  },

  onGoMembership() {
    this.setData({ lockShow: false })
    wx.navigateTo({ url: '/subpkg-mine/pages/membership/membership' })
  },

  onSyncHint() {
    const text = this.data.formal
      ? '云同步接口接入后，心得与收藏会随账号同步；现在保存在本机。'
      : '绑定手机号后可开启云同步；现在的内容保存在本机，不会因退出而丢失。'
    wx.showToast({ title: text, icon: 'none' })
  },

  noop() {}
})
