const library = require('../../../services/library')

Page({
  data: {
    id: '',
    isDetail: false,
    list: null,
    items: [],
    lists: [],
    vip: false,
    loading: true
  },

  onLoad(options) {
    const id = options.id || ''
    this.setData({ id, isDetail: !!id })
    this.load()
  },

  onShow() {
    if (this.data.isDetail) this.load()
  },

  load() {
    if (this.data.isDetail) {
      const list = library.getBooklist(this.data.id)
      if (!list) {
        this.setData({ loading: false })
        return
      }
      library.isVip().then((vip) => {
        const items = list.books.map((book, index) => {
          const entry = library.shelfEntry(book.id)
          return {
            key: book.id,
            id: book.id,
            title: book.title,
            author: book.author,
            category: book.category,
            accent: book.accent,
            why: book.why,
            index: index + 1,
            statusText: entry ? library.statusText(entry.status) : '',
            locked: !vip && index >= 2
          }
        })
        this.setData({ list, items, vip, loading: false })
      })
      return
    }

    const lists = library.booklists().map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      intro: item.intro,
      level: item.level,
      accent: item.coverAccent,
      count: item.items.length,
      covers: item.items.slice(0, 3).map((entry) => {
        const book = library.getBook(entry.bookId)
        return book ? { id: book.id, title: book.title, accent: book.accent } : null
      }).filter(Boolean)
    }))
    this.setData({ lists, loading: false })
  },

  onOpenList(e) {
    wx.navigateTo({ url: '/subpkg-library/pages/list/list?id=' + e.currentTarget.dataset.id })
  },

  onOpenBook(e) {
    wx.navigateTo({ url: '/subpkg-library/pages/book/book?id=' + e.currentTarget.dataset.id })
  },

  onNodeTap(e) {
    const { id, index, locked } = e.currentTarget.dataset
    if (locked === true || locked === 'true') {
      this.onLocked({ currentTarget: { dataset: { index } } })
      return
    }
    wx.navigateTo({ url: '/subpkg-library/pages/book/book?id=' + id })
  },

  onLocked(e) {
    const index = e.currentTarget.dataset.index
    if (index >= 2) {
      wx.showModal({
        title: '会员阅读路径',
        content: '前 2 段路径可预览，会员可解锁完整顺序、进度与书库报告。',
        confirmText: '了解会员',
        cancelText: '暂不需要',
        success: (res) => {
          if (res.confirm) wx.navigateTo({ url: '/subpkg-mine/pages/membership/membership' })
        }
      })
    }
  },

  goShelf() {
    wx.navigateTo({ url: '/subpkg-library/pages/mine/mine' })
  },

  onShareAppMessage() {
    const list = this.data.list
    return {
      title: list ? list.title + ' · 红色书库' : '红色书库 · 主题书单',
      path: list
        ? '/subpkg-library/pages/list/list?id=' + list.id
        : '/pages/library/index'
    }
  }
})
