const library = require('../../../services/library')
const { formatDate } = require('../../../utils/format')

Page({
  data: {
    tab: 'shelf',
    filter: 'all',
    shelf: [],
    shelfAll: [],
    notes: [],
    stats: { books: 0, reading: 0, done: 0, wish: 0, notes: 0 },
    vip: false,
    reportShow: false,
    report: null,
    loading: true
  },

  onShow() {
    this.load()
  },

  onPullDownRefresh() {
    this.load(() => wx.stopPullDownRefresh())
  },

  load(done) {
    library.isVip().then((vip) => {
      const shelfAll = library.shelfList().map((item) =>
        Object.assign({}, item, { dateText: formatDate(item.updatedAt) })
      )
      const notes = library.noteList().map((item) =>
        Object.assign({}, item, { dateText: formatDate(item.updatedAt) })
      )
      this.setData(
        {
          shelfAll,
          notes,
          stats: library.stats(),
          vip,
          loading: false
        },
        () => this.applyFilter()
      )
      if (done) done()
    })
  },

  applyFilter() {
    const filter = this.data.filter
    const shelf =
      filter === 'all'
        ? this.data.shelfAll
        : this.data.shelfAll.filter((item) => item.status === filter)
    this.setData({ shelf })
  },

  onTab(e) {
    this.setData({ tab: e.currentTarget.dataset.tab })
  },

  onFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.filter }, () => this.applyFilter())
  },

  onOpenBook(e) {
    wx.navigateTo({ url: '/subpkg-library/pages/book/book?id=' + e.currentTarget.dataset.id })
  },

  onStatus(e) {
    const id = e.currentTarget.dataset.id
    wx.showActionSheet({
      itemList: ['想读', '在读', '已读完', '移出书库'],
      success: (res) => {
        if (res.tapIndex === 3) {
          library.removeShelf(id)
        } else {
          library.setShelf(id, library.SHELF_STATUS[res.tapIndex])
        }
        this.load()
      }
    })
  },

  onOpenReport() {
    if (!this.data.vip) {
      wx.showModal({
        title: '会员权益',
        content: '书库报告会按你的书架与笔记生成统计摘要，是会员权益；日常书目与摘录仍可免费浏览。',
        confirmText: '了解会员',
        cancelText: '暂不需要',
        success: (res) => {
          if (res.confirm) wx.navigateTo({ url: '/subpkg-mine/pages/membership/membership' })
        }
      })
      return
    }
    const report = library.report()
    report.dateText = formatDate(report.updatedAt)
    this.setData({ reportShow: true, report })
  },

  closeReport() {
    this.setData({ reportShow: false })
  },

  goLibrary() {
    wx.switchTab({ url: '/pages/library/index' })
  },

  noop() {}
})
