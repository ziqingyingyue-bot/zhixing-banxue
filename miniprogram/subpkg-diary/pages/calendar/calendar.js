const red = require('../../../services/red')

const WEEK = ['一', '二', '三', '四', '五', '六', '日']

function pad(n) {
  return n < 10 ? '0' + n : String(n)
}

function dateStr(year, month, day) {
  return year + '-' + pad(month) + '-' + pad(day)
}

Page({
  data: {
    week: WEEK,
    year: 0,
    month: 0,
    monthLabel: '',
    weeks: [],
    legend: { free: 7 },
    lockShow: false,
    lockDate: ''
  },

  onLoad() {
    const now = new Date()
    this.setData({ year: now.getFullYear(), month: now.getMonth() + 1 })
    this.build()
  },

  onShow() {
    if (this.data.year) this.build()
  },

  build() {
    const year = this.data.year
    const month = this.data.month
    red.isVip().then((vip) => {
      const first = new Date(year, month - 1, 1)
      const offset = (first.getDay() + 6) % 7
      const total = new Date(year, month, 0).getDate()
      const prevTotal = new Date(year, month - 1, 0).getDate()
      const todayStr = dateStr(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate())

      const cells = []
      for (let i = 0; i < offset; i += 1) {
        const day = prevTotal - offset + 1 + i
        cells.push({ key: 'p' + i, day, inMonth: false })
      }
      for (let day = 1; day <= total; day += 1) {
        const ds = dateStr(year, month, day)
        const cards = red.cardsByDate(ds)
        const hasCard = cards.length > 0
        const card = cards[0]
        cells.push({
          key: ds,
          date: ds,
          day,
          inMonth: true,
          hasCard,
          cardId: card ? card.id : '',
          cardTitle: card ? card.title : '',
          checked: red.hasChecked(ds),
          locked: hasCard && !vip && !red.canAccess(card, vip),
          isToday: ds === todayStr,
          isFuture: ds > todayStr
        })
      }
      let next = 1
      while (cells.length % 7 !== 0) {
        cells.push({ key: 'n' + next, day: next, inMonth: false })
        next += 1
      }
      const weeks = []
      for (let i = 0; i < cells.length; i += 7) {
        weeks.push({ key: 'w' + i, days: cells.slice(i, i + 7) })
      }
      this.setData({
        weeks,
        monthLabel: year + ' 年 ' + month + ' 月',
        vip
      })
    })
  },

  onPrev() {
    let year = this.data.year
    let month = this.data.month - 1
    if (month < 1) {
      month = 12
      year -= 1
    }
    this.setData({ year, month })
    this.build()
  },

  onNext() {
    let year = this.data.year
    let month = this.data.month + 1
    if (month > 12) {
      month = 1
      year += 1
    }
    this.setData({ year, month })
    this.build()
  },

  onToday() {
    const now = new Date()
    this.setData({ year: now.getFullYear(), month: now.getMonth() + 1 })
    this.build()
  },

  onTapDay(e) {
    const day = e.currentTarget.dataset
    if (!day.inMonth || !day.date) return
    if (day.locked) {
      this.setData({ lockShow: true, lockDate: day.date })
      return
    }
    if (!day.hasCard) {
      wx.showToast({ title: '这一天没有卡片', icon: 'none' })
      return
    }
    wx.navigateTo({ url: '/subpkg-diary/pages/detail/detail?id=' + day.cardId })
  },

  onCloseLock() {
    this.setData({ lockShow: false })
  },

  onGoMembership() {
    this.setData({ lockShow: false })
    wx.navigateTo({ url: '/subpkg-mine/pages/membership/membership' })
  }
})
