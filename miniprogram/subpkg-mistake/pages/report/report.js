const mistake = require('../../../services/mistake')
const format = require('../../../utils/format')

Page({
  data: {
    report: null,
    empty: true,
    todayText: ''
  },

  onShow() {
    this.load()
  },

  load() {
    const report = mistake.report()
    const maxDay = Math.max(1, report.max7 || 0)
    const last7 = report.last7.map((day) => {
      return Object.assign({}, day, {
        percent: Math.round((day.count / maxDay) * 100)
      })
    })
    this.setData({
      report: Object.assign({}, report, { last7 }),
      empty: report.total === 0,
      todayText: format.shortDate(Date.now())
    })
  },

  onPractice() {
    wx.navigateTo({ url: '/subpkg-mistake/pages/practice/practice?mode=practice' })
  },

  onAdd() {
    wx.navigateTo({ url: '/subpkg-mistake/pages/edit/edit' })
  },

  onBack() {
    wx.switchTab({ url: '/pages/mistake/index' })
  },

  onPullDownRefresh() {
    this.load()
    wx.stopPullDownRefresh()
  }
})
