const mistake = require('../../services/mistake')

Page({
  data: {
    list: [],
    filter: 'all',
    stats: { total: 0, todo: 0, mastered: 0, due: 0 },
    filters: [
      { key: 'all', label: '全部' },
      { key: 'todo', label: '待复习' },
      { key: 'mastered', label: '已掌握' }
    ]
  },

  onShow() {
    this.refresh()
  },

  refresh() {
    const stats = mistake.stats()
    const list = mistake.list(this.data.filter)
    this.setData({ stats, list })
  },

  onFilter(e) {
    const filter = e.currentTarget.dataset.filter
    if (filter === this.data.filter) return
    this.setData({ filter }, () => this.refresh())
  },

  onAdd() {
    wx.navigateTo({ url: '/subpkg-mistake/pages/edit/edit' })
  },

  onOpen(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: '/subpkg-mistake/pages/detail/detail?id=' + id })
  },

  onPractice() {
    wx.navigateTo({ url: '/subpkg-mistake/pages/practice/practice?mode=practice' })
  },

  onReport() {
    wx.navigateTo({ url: '/subpkg-mistake/pages/report/report' })
  },

  onPullDownRefresh() {
    this.refresh()
    wx.stopPullDownRefresh()
  }
})
