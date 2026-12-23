const red = require('../../../services/red')
const auth = require('../../../services/auth')

Page({
  data: {
    card: null,
    draft: '',
    count: 0,
    saved: false,
    formal: false,
    noteMax: red.NOTE_MAX,
    notFound: false
  },

  onLoad(options) {
    const id = options.id || ''
    const card = id ? red.getCard(id) : red.todayCard()
    if (!card) {
      this.setData({ notFound: true })
      return
    }
    const note = red.getNote(card.id)
    const session = auth.getSession()
    const draft = note ? note.text : ''
    this.setData({
      card: {
        id: card.id,
        title: card.title,
        date: card.date,
        period: card.period
      },
      draft,
      count: draft.length,
      formal: !!(session && session.formal),
      saved: false
    })
  },

  onInput(e) {
    const value = String(e.detail.value || '').slice(0, this.data.noteMax)
    this.setData({ draft: value, count: value.length, saved: false })
  },

  onSave() {
    if (!this.data.draft.trim()) {
      wx.showToast({ title: '写点什么再保存', icon: 'none' })
      return
    }
    red.saveNote(this.data.card.id, this.data.draft)
    this.setData({ saved: true })
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
    wx.showToast({ title: '已保存到本机', icon: 'none' })
  },

  onDelete() {
    wx.showModal({
      title: '删除这条心得？',
      content: '删除后无法恢复，卡片本身不受影响。',
      confirmText: '删除',
      confirmColor: '#A32B22',
      success: (res) => {
        if (!res.confirm) return
        red.removeNote(this.data.card.id)
        this.setData({ draft: '', count: 0, saved: false })
        wx.showToast({ title: '已删除', icon: 'none' })
      }
    })
  },

  onBackToCard() {
    wx.navigateTo({ url: '/subpkg-diary/pages/detail/detail?id=' + this.data.card.id })
  },

  onSyncHint() {
    const text = this.data.formal
      ? '云同步接口接入后，心得会随账号同步；现在先保存在本机。'
      : '绑定手机号后可开启云同步；当前内容已保存在本机，不会丢失。'
    wx.showToast({ title: text, icon: 'none' })
  }
})
