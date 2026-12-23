const library = require('../../services/library')

Page({
  data: {
    categories: [],
    category: '全部',
    books: [],
    booklists: [],
    shelf: { books: 0, reading: 0, done: 0, notes: 0 },
    loading: true
  },

  onLoad() {
    this.setData({ categories: library.categories() })
  },

  onShow() {
    this.load()
  },

  onPullDownRefresh() {
    this.load(() => wx.stopPullDownRefresh())
  },

  load(done) {
    const books = library.listBooks(this.data.category).map((book) => library.decorate(book))
    const booklists = library.booklists().map((list) => ({
      id: list.id,
      title: list.title,
      subtitle: list.subtitle,
      level: list.level,
      accent: list.coverAccent,
      count: list.items.length
    }))
    this.setData({
      books,
      booklists,
      shelf: library.stats(),
      loading: false
    })
    if (done) done()
  },

  onCategory(e) {
    const category = e.currentTarget.dataset.category
    if (category === this.data.category) return
    this.setData({ category }, () => this.load())
  },

  onOpenBook(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: '/subpkg-library/pages/book/book?id=' + id })
  },

  onOpenList(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: '/subpkg-library/pages/list/list?id=' + id })
  },

  onOpenListIndex() {
    wx.navigateTo({ url: '/subpkg-library/pages/list/list' })
  },

  onOpenShelf() {
    wx.navigateTo({ url: '/subpkg-library/pages/mine/mine' })
  },

  onShareAppMessage() {
    return { title: '行知伴学 · 红色书库导读', path: '/pages/library/index' }
  }
})
