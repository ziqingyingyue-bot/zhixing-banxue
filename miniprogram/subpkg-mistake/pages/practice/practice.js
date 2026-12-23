const mistake = require('../../../services/mistake')

const LIMIT = { practice: 5, review: 6 }

Page({
  data: {
    mode: 'practice',
    queue: [],
    total: 0,
    index: 0,
    current: null,
    percent: 0,
    progress: '',
    showHint: false,
    flipped: false,
    practiceText: '',
    empty: false,
    finished: false,
    done: 0,
    correct: 0
  },

  onLoad(options) {
    const mode = options && options.mode === 'review' ? 'review' : 'practice'
    this.setData({ mode })
    this.load(mode)
  },

  load(mode) {
    const queue = mode === 'review' ? mistake.reviewQueue(LIMIT.review) : mistake.practiceQueue(LIMIT.practice)
    const total = queue.length
    this.setData({
      queue,
      total,
      index: 0,
      current: total ? queue[0] : null,
      percent: total ? Math.round(100 / total) : 0,
      progress: total ? '第 1 / ' + total + ' 题' : '',
      showHint: false,
      flipped: false,
      practiceText: '',
      empty: total === 0,
      finished: false,
      done: 0,
      correct: 0
    })
  },

  onMode(e) {
    const mode = e.currentTarget.dataset.mode
    if (mode === this.data.mode) return
    this.setData({ mode })
    this.load(mode)
  },

  onInput(e) {
    this.setData({ practiceText: e.detail.value })
  },

  onToggleHint() {
    this.setData({ showHint: !this.data.showHint })
  },

  onFlip() {
    this.setData({ flipped: !this.data.flipped })
  },

  next() {
    const nextIndex = this.data.index + 1
    if (nextIndex >= this.data.queue.length) {
      this.setData({ finished: true, current: null, percent: 100 })
      return
    }
    this.setData({
      index: nextIndex,
      current: this.data.queue[nextIndex],
      percent: Math.round(((nextIndex + 1) / this.data.total) * 100),
      progress: '第 ' + (nextIndex + 1) + ' / ' + this.data.total + ' 题',
      showHint: false,
      flipped: false,
      practiceText: ''
    })
  },

  onJudge(e) {
    const correct = e.currentTarget.dataset.correct === 'true'
    const current = this.data.current
    if (!current) return
    mistake.submitPractice(current.id, correct)
    this.setData({
      done: this.data.done + 1,
      correct: this.data.correct + (correct ? 1 : 0)
    })
    this.next()
  },

  onRate(e) {
    const correct = e.currentTarget.dataset.correct === 'true'
    const current = this.data.current
    if (!current) return
    mistake.submitPractice(current.id, correct)
    this.setData({
      done: this.data.done + 1,
      correct: this.data.correct + (correct ? 1 : 0)
    })
    this.next()
  },

  onSkip() {
    this.next()
  },

  onRestart() {
    this.load(this.data.mode)
  },

  onAdd() {
    wx.navigateTo({ url: '/subpkg-mistake/pages/edit/edit' })
  },

  onReport() {
    wx.navigateTo({ url: '/subpkg-mistake/pages/report/report' })
  },

  onBack() {
    wx.switchTab({ url: '/pages/mistake/index' })
  }
})
