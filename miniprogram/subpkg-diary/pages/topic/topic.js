const red = require('../../../services/red')

const PREVIEW = 3

Page({
  data: {
    mode: 'list',
    topics: [],
    topic: null,
    cards: [],
    vip: false,
    preview: PREVIEW,
    lockShow: false,
    lockTitle: ''
  },

  onLoad(options) {
    this.topicId = options.id || ''
    red.isVip().then((vip) => {
      this.setData({ vip })
      if (this.topicId) {
        this.loadDetail()
      } else {
        this.loadList()
      }
    })
  },

  loadList() {
    const topics = red.topics().map((topic) => {
      const dates = topic.cardIds
        .map((id) => red.getCard(id))
        .filter(Boolean)
        .map((card) => card.date)
        .sort()
      return Object.assign({}, topic, {
        range: dates.length ? dates[0] + ' 至 ' + dates[dates.length - 1] : ''
      })
    })
    this.setData({ mode: 'list', topics })
  },

  loadDetail() {
    const topic = red.getTopic(this.topicId)
    if (!topic) {
      wx.showToast({ title: '没有找到这个主题', icon: 'none' })
      return
    }
    const cards = topic.cards.map((card, index) => ({
      id: card.id,
      date: card.date,
      title: card.title,
      summary: card.summary,
      locked: !this.data.vip && index >= PREVIEW
    }))
    wx.setNavigationBarTitle({ title: topic.title })
    this.setData({ mode: 'detail', topic, cards })
  },

  onOpenTopic(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: '/subpkg-diary/pages/topic/topic?id=' + id })
  },

  onOpenCard(e) {
    const data = e.currentTarget.dataset
    if (data.locked) {
      this.setData({
        lockShow: true,
        lockTitle: '这个主题的更多卡片需要会员'
      })
      return
    }
    wx.navigateTo({ url: '/subpkg-diary/pages/detail/detail?id=' + data.id })
  },

  onCloseLock() {
    this.setData({ lockShow: false })
  },

  onGoMembership() {
    this.setData({ lockShow: false })
    wx.navigateTo({ url: '/subpkg-mine/pages/membership/membership' })
  }
})
