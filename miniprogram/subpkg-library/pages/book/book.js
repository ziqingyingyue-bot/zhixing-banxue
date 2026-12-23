const library = require('../../../services/library')
const config = require('../../../config')

Page({
  data: {
    book: null,
    loading: true,
    notFound: false,
    tocOpen: false,
    shelfText: '加入书库',
    shelfStatus: '',
    noteText: '',
    vip: false,
    isMock: config.MOCK,
    guide: { used: 0, limit: 5, remaining: 5 },
    threadLimit: 0,
    starters: library.STARTER_QUESTIONS,
    aiShow: false,
    aiDraft: '',
    aiMessages: [],
    aiScrollTop: 0,
    aiSending: false,
    aiUsageText: '今日剩余 5 次',
    threadShow: false,
    threadText: '',
    threadSending: false,
    threadError: '',
    noteShow: false,
    noteDraft: '',
    noteCount: 0
  },

  onLoad(options) {
    this.bookId = options.id || ''
    this.aiBuffer = ''
    this.aiFlushTimer = null
    this.threadBuffer = ''
    this.threadFlushTimer = null
    this.load()
  },

  onShow() {
    if (this.data.book) this.refreshLocal()
  },

  load() {
    const book = library.decorate(library.getBook(this.bookId))
    if (!book) {
      this.setData({ loading: false, notFound: true })
      return
    }
    const excerpts = (book.excerpts || []).map((item) =>
      Object.assign({}, item, { source: library.excerptSource(book, item) })
    )
    const toc = (book.toc || []).map((item, index) =>
      Object.assign({}, item, { index: String(index + 1).padStart(2, '0') })
    )
    this.setData(
      {
        book: Object.assign({}, book, { excerpts, toc }),
        loading: false,
        noteText: library.getNote(book.id),
        shelfStatus: book.shelfStatus,
        shelfText: book.shelfStatus ? book.shelfStatusText : '加入书库'
      },
      () => this.refreshVip()
    )
  },

  refreshLocal() {
    const book = library.decorate(library.getBook(this.bookId))
    if (!book) return
    this.setData({
      shelfStatus: book.shelfStatus,
      shelfText: book.shelfStatus ? book.shelfStatusText : '加入书库'
    })
  },

  refreshVip() {
    library
      .isVip()
      .then((vip) => {
        const guide = library.guideUsage(vip)
        this.setData({
          vip,
          guide,
          threadLimit: library.VIP_THREAD_PER_DAY,
          aiUsageText: '今日剩余 ' + guide.remaining + ' 次'
        })
      })
      .catch(() => {})
  },

  // ── 书架 ──────────────────────────────────────────────
  onShelf() {
    const actions = ['想读', '在读', '已读完']
    if (this.data.shelfStatus) actions.push('移出书库')
    wx.showActionSheet({
      itemList: actions,
      success: (res) => {
        const index = res.tapIndex
        if (index === 3) {
          library.removeShelf(this.bookId)
        } else {
          library.setShelf(this.bookId, library.SHELF_STATUS[index])
        }
        this.refreshLocal()
        wx.showToast({ title: index === 3 ? '已移出书库' : '已更新阅读状态', icon: 'none' })
      }
    })
  },

  onToggleToc() {
    this.setData({ tocOpen: !this.data.tocOpen })
  },

  // ── 心得笔记 ──────────────────────────────────────────
  openNote() {
    this.setData({
      noteShow: true,
      noteDraft: this.data.noteText,
      noteCount: this.data.noteText.length
    })
  },

  closeNote() {
    this.setData({ noteShow: false })
  },

  onNoteInput(e) {
    const value = e.detail.value || ''
    this.setData({ noteDraft: value, noteCount: value.length })
  },

  saveNote() {
    const text = (this.data.noteDraft || '').trim()
    if (!text) {
      wx.showToast({ title: '写点什么再保存', icon: 'none' })
      return
    }
    library.saveNote(this.bookId, text)
    this.setData({ noteText: text, noteShow: false })
    wx.showToast({ title: '已保存在本机', icon: 'none' })
  },

  deleteNote() {
    wx.showModal({
      title: '删除这条笔记？',
      content: '删除后无法恢复，仅影响本机记录。',
      confirmText: '删除',
      confirmColor: '#A32B22',
      success: (res) => {
        if (!res.confirm) return
        library.removeNote(this.bookId)
        this.setData({ noteText: '', noteDraft: '', noteCount: 0, noteShow: false })
      }
    })
  },

  // ── AI 导读 ──────────────────────────────────────────
  openAi() {
    if (this.data.guide.remaining <= 0 && !this.data.vip) {
      this.promptMembership('今天的导读次数用完了')
      return
    }
    this.setData({ aiShow: true })
  },

  closeAi() {
    this.stopAi()
    this.setData({ aiShow: false })
  },

  onStarterQuick(e) {
    this.setData({ aiShow: true, aiDraft: e.currentTarget.dataset.q })
  },

  onAiInput(e) {
    this.setData({ aiDraft: e.detail.value })
  },

  onStarter(e) {
    this.setData({ aiDraft: e.currentTarget.dataset.q }, () => this.sendAi())
  },

  sendAi() {
    const question = (this.data.aiDraft || '').trim()
    if (!question) return
    if (this.data.aiSending) return

    if (config.AI_MOCK) {
 used = library.consumeGuide(this.data.vip)
      if (!used.ok) {
        this.promptMembership('今天的导读次数用完了')
        return
      }
      this.setData({ guide: library.guideUsage(this.data.vip) })
    }

    const messages = this.data.aiMessages.concat([
      {
        id: 'u' + Date.now(),
        role: 'user',
        content: question,
        status: 'done'
      },
      {
        id: 'a' + Date.now(),
        role: 'ai',
        content: '',
        status: 'streaming',
        phase: '',
        error: ''
      }
    ])
    this.setData({ aiMessages: messages, aiDraft: '', aiSending: true }, () => this.scrollAi())

    this.aiBuffer = ''
    this.aiStream = library.askBook(this.data.book, question, {
      onFrame: (frame) => this.onAiFrame(frame),
      onDone: () => this.finishAi(),
      onError: (err) => this.failAi(err)
    })
  },

  onAiFrame(frame) {
    if (!frame) return
    if (frame.t === 'phase') {
      this.patchAi({ phase: frame.text || '' })
      return
    }
    if (frame.t !== 'delta' || !frame.text) return
    this.aiBuffer += frame.text
    if (this.aiFlushTimer) return
    this.aiFlushTimer = setTimeout(() => {
      this.aiFlushTimer = null
      const text = this.aiBuffer
      this.aiBuffer = ''
      const messages = this.data.aiMessages.slice()
      const last = messages[messages.length - 1]
      if (!last || last.role !== 'ai') return
      last.content += text
      last.phase = ''
      this.setData({ aiMessages: messages }, () => this.scrollAi())
    }, 60)
  },

  patchAi(patch) {
    const messages = this.data.aiMessages.slice()
    const last = messages[messages.length - 1]
    if (!last || last.role !== 'ai') return
    Object.assign(last, patch)
    this.setData({ aiMessages: messages })
  },

  finishAi() {
    if (this.aiFlushTimer) {
      clearTimeout(this.aiFlushTimer)
      this.aiFlushTimer = null
    }
    if (this.aiBuffer) {
      const text = this.aiBuffer
      this.aiBuffer = ''
      this.patchAi({ content: (this.data.aiMessages.slice(-1)[0].content || '') + text })
    }
    this.patchAi({ status: 'done', phase: '' })
    this.setData({ aiSending: false })
    this.refreshVip()
  },

  failAi(err) {
    if (this.aiFlushTimer) clearTimeout(this.aiFlushTimer)
    this.aiFlushTimer = null
    this.aiBuffer = ''
    this.patchAi({
      status: 'error',
      phase: '',
      error: (err && err.message) || '导读中断了，请重试'
    })
    this.setData({ aiSending: false })
  },

  stopAi() {
    if (this.aiStream && this.aiStream.abort) this.aiStream.abort()
    this.aiStream = null
    if (!this.data.aiSending) return
    this.setData({ aiSending: false })
    this.patchAi({ status: 'done', phase: '' })
  },

  onAiRetry() {
    const messages = this.data.aiMessages.slice()
    const last = messages[messages.length - 1]
    if (!last || last.role !== 'ai') return
    const prev = messages[messages.length - 2]
    if (!prev || prev.role !== 'user') return
    messages.pop()
    this.setData({ aiMessages: messages, aiSending: true }, () => this.retryAsk(prev.content))
  },

  retryAsk(question) {
    const messages = this.data.aiMessages.concat([
      {
        id: 'a' + Date.now(),
        role: 'ai',
        content: '',
        status: 'streaming',
        phase: '',
        error: ''
      }
    ])
    this.setData({ aiMessages: messages }, () => this.scrollAi())
    this.aiBuffer = ''
    this.aiStream = library.askBook(this.data.book, question, {
      onFrame: (frame) => this.onAiFrame(frame),
      onDone: () => this.finishAi(),
      onError: (err) => this.failAi(err)
    })
  },

  scrollAi() {
    // 用 data 里的值累加：实例字段在页面重建后会是 undefined，导致滚动位置回弹到顶
    const scrollTop = (this.data.aiScrollTop || 0) + 9999
    this.setData({ aiScrollTop: scrollTop })
  },

  // ── 脉络梳理（会员） ──────────────────────────────────
  onThread() {
    if (!this.data.vip) {
      this.promptMembership('脉络梳理是会员权益')
      return
    }
    if (config.AI_MOCK) {
 used = library.consumeThread(this.data.vip)
      if (!used.ok) {
        wx.showToast({ title: '今天的脉络梳理次数用完了', icon: 'none' })
        return
      }
    }
    this.setData({ threadShow: true, threadSending: true, threadText: '', threadError: '' })
    this.threadBuffer = ''
    this.threadStream = library.threadBook(this.data.book, {
      onFrame: (frame) => this.onThreadFrame(frame),
      onDone: () => this.finishThread(),
      onError: (err) => this.failThread(err)
    })
  },

  onThreadFrame(frame) {
    if (!frame || frame.t !== 'delta' || !frame.text) return
    this.threadBuffer += frame.text
    if (this.threadFlushTimer) return
    this.threadFlushTimer = setTimeout(() => {
      this.threadFlushTimer = null
      const text = this.threadBuffer
      this.threadBuffer = ''
      this.setData({ threadText: this.data.threadText + text })
    }, 80)
  },

  finishThread() {
    if (this.threadFlushTimer) clearTimeout(this.threadFlushTimer)
    this.threadFlushTimer = null
    if (this.threadBuffer) {
      this.setData({ threadText: this.data.threadText + this.threadBuffer })
      this.threadBuffer = ''
    }
    this.setData({ threadSending: false })
  },

  failThread(err) {
    if (this.threadFlushTimer) clearTimeout(this.threadFlushTimer)
    this.threadFlushTimer = null
    this.threadBuffer = ''
    this.setData({
      threadSending: false,
      threadError: (err && err.message) || '梳理中断了，请重试'
    })
  },

  stopThread() {
    if (this.threadStream && this.threadStream.abort) this.threadStream.abort()
    this.threadStream = null
    this.setData({ threadSending: false })
    this.finishThread()
  },

  closeThread() {
    this.stopThread()
    this.setData({ threadShow: false })
  },

  promptMembership(reason) {
    wx.showModal({
      title: '会员权益',
      content: (reason ? reason + '。' : '') + '开通会员后可用：导读 50 次/天、脉络梳理、阅读路径与书库报告。',
      confirmText: '了解会员',
      cancelText: '暂不需要',
      success: (res) => {
        if (res.confirm) {
          wx.navigateTo({ url: '/subpkg-mine/pages/membership/membership' })
        }
      }
    })
  },

  noop() {},

  onShareAppMessage() {
    const book = this.data.book
    return {
      title: book ? '《' + book.title + '》· 红色书库导读' : '行知伴学 · 红色书库',
      path: '/subpkg-library/pages/book/book?id=' + this.bookId
    }
  }
})
