const red = require('../../../services/red')
const format = require('../../../utils/format')
const config = require('../../../config')

const AI_ERRORS = {
  AI_CONTENT_RISK: '这个问题可能涉及不适合的内容，换个问法再试一次。',
  AI_UPSTREAM_ERROR: 'AI 暂时不可用，可以先看卡片正文与来源。',
  AI_TIMEOUT: '这次回答超时了，可以重试。',
  AI_CONTEXT_TOO_LONG: '对话有点长，先清空再问会更准确。',
  AI_FORBIDDEN: '这个功能需要会员，可在「我的」查看。',
  QUOTA_EXCEEDED: '今天的次数用完了，明天 0 点恢复。',
  NETWORK: '网络不可用，请检查连接后重试。',
  DEFAULT: '回答生成失败，可以重试。'
}

function parseDate(dateStr) {
  return new Date(dateStr + 'T00:00:00')
}

Page({
  data: {
    loading: true,
    notFound: false,
    card: null,
    source: null,
    dateText: '',
    today: false,
    locked: false,
    vip: false,
    favorite: false,
    checked: false,
    related: [],
    note: '',
    noteSavedAt: '',
    noteEditor: false,
    noteDraft: '',
    aiOpen: false,
    aiMode: 'qa',
    aiMessages: [],
    aiDraft: '',
    aiStreaming: false,
    aiPhase: '',
    aiScrollTop: 0,
    aiUsage: { used: 0, limit: 3, remaining: 3 },
    deepText: '',
    deepStreaming: false,
    deepError: '',
    comicApproved: true,
    STARTER_QUESTIONS: red.STARTER_QUESTIONS
  },

  onLoad(options) {
    this.cardId = options.id || ''
    this.load()
  },

  onUnload() {
    this.stopAi()
    this.deepAbort()
    if (this.flushTimer) clearTimeout(this.flushTimer)
    if (this.scrollTimer) clearTimeout(this.scrollTimer)
    if (this.deepTimer) clearTimeout(this.deepTimer)
  },

  load() {
    const card = red.getCard(this.cardId) || red.todayCard()
    if (!card) {
      this.setData({ loading: false, notFound: true })
      return
    }
    this.cardId = card.id

    red.isVip().then((vip) => {
      const checked = red.hasChecked(card.date)
      const note = red.getNote(card.id)
      red.markRead(card.id)
      this.setData({
        loading: false,
        notFound: false,
        vip,
        locked: !red.canAccess(card, vip),
        favorite: red.isFavorite(card.id),
        checked,
        note: note ? note.text : '',
        noteSavedAt: note && note.updatedAt ? format.shortDate(note.updatedAt) : '',
        aiUsage: red.cardAiUsage(vip),
        today: card.date === format.formatDate(Date.now()),
        dateText: format.shortDate(parseDate(card.date)),
        card,
        source: card.source,
        related: this.relatedCards(card)
      })
    })
  },

  relatedCards(card) {
    const topicIds = card.topicIds || []
    if (!topicIds.length) return []
    const topic = red.getTopic(topicIds[0])
    if (!topic) return []
    return topic.cards.filter((item) => item.id !== card.id).slice(0, 3)
  },

  onRetryLoad() {
    this.setData({ loading: true, notFound: false })
    this.load()
  },

  // ── 收藏 / 打卡 / 心得 ────────────────────────────────────
  onToggleFavorite() {
    const added = red.toggleFavorite(this.cardId)
    this.setData({ favorite: added })
    wx.showToast({ title: added ? '已收藏' : '已取消收藏', icon: 'none' })
  },

  onCheckin() {
    if (this.data.checked) {
      wx.showToast({ title: '今天已经打过卡了', icon: 'none' })
      return
    }
    const result = red.checkIn()
    this.setData({ checked: true })
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
    wx.showToast({ title: '已连续 ' + result.streak + ' 天', icon: 'none' })
  },

  onOpenNote() {
    this.setData({ noteEditor: true, noteDraft: this.data.note })
  },

  onCloseNote() {
    this.setData({ noteEditor: false })
  },

  onNoteInput(e) {
    this.setData({ noteDraft: e.detail.value })
  },

  onSaveNote() {
    const saved = red.saveNote(this.cardId, this.data.noteDraft)
    this.setData({
      note: saved ? saved.text : '',
      noteSavedAt: saved ? format.shortDate(Date.now()) : '',
      noteEditor: false
    })
    wx.showToast({ title: saved ? '心得已保存在本机' : '已清空心得', icon: 'none' })
  },

  // ── AI 小问答 ────────────────────────────────────────────
  onOpenAi() {
    if (this.data.locked) {
      this.goMembership('这张卡片需要会员才能查看全文与提问')
      return
    }
    this.setData({ aiOpen: true, aiMode: 'qa' })
  },

  onCloseAi() {
    this.stopAi()
    this.deepAbort()
    this.setData({ aiOpen: false, aiDraft: '', deepText: '', deepError: '' })
  },

  onAskStarter(e) {
    const question = e.currentTarget.dataset.q
    if (!question) return
    this.sendQuestion(question)
  },

  onAiInput(e) {
    this.setData({ aiDraft: e.detail.value })
  },

  onAiSend() {
    const question = String(this.data.aiDraft || '').trim()
    if (!question) return
    this.setData({ aiDraft: '' })
    this.sendQuestion(question)
  },

  sendQuestion(question) {
    if (this.data.aiStreaming) return
    const usage = red.cardAiUsage(this.data.vip)
    if (usage.remaining <= 0) {
      this.goMembership('今天的卡片问答次数用完了，明天 0 点恢复；会员每天 30 次')
      return
    }

    const consume = config.AI_MOCK ? red.consumeCardAi(this.data.vip) : usage
    if (config.AI_MOCK && !consume.ok) {
      this.goMembership('今天的卡片问答次数用完了')
      return
    }

    const id = 'ai_' + Date.now()
    const messages = this.data.aiMessages.concat([
      { id: id + '_q', role: 'user', content: question },
      {
        id: id,
        role: 'ai',
        content: '',
        status: 'streaming',
        phase: '正在对照卡片资料',
        error: ''
      }
    ])
    this.setData({
      aiMessages: messages,
      aiStreaming: true,
      aiPhase: '',
      aiUsage: consume
    })
    this.scrollAiToBottom()

    this.pendingText = ''
    this.aiAbort = red.askCard(this.data.card, question, {
      onFrame: (frame) => this.onAiFrame(id, frame),
      onDone: () => this.onAiDone(id),
      onError: (err) => this.onAiError(id, err)
    })
  },

  onAiFrame(id, frame) {
    if (!frame) return
    if (frame.t === 'phase') {
      this.setData({ aiPhase: frame.text || '' })
      return
    }
    if (frame.t !== 'delta' || !frame.text) return
    this.pendingText += frame.text
    if (this.flushTimer) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null
      this.flushAiText()
    }, 60)
  },

  flushAiText() {
    const messages = this.data.aiMessages.slice()
    const last = messages[messages.length - 1]
    if (!last || last.role !== 'ai') return
    last.content = this.pendingText
    this.setData({ aiMessages: messages })
    this.scrollAiToBottom()
  },

  onAiDone(id) {
    if (!this.data.aiStreaming) return
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    const messages = this.data.aiMessages.map((item) =>
      item.id === id
        ? Object.assign({}, item, { content: this.pendingText, status: 'done', phase: '' })
        : item
    )
    this.setData({
      aiMessages: messages,
      aiStreaming: false,
      aiPhase: '',
      aiUsage: red.cardAiUsage(this.data.vip)
    })
    this.scrollAiToBottom()
  },

  onAiError(id, err) {
    // 用户主动停止后，底层请求仍可能回报中断；此时不要覆盖已完成状态
    if (!this.data.aiStreaming) return
    const code = (err && err.code) || 'DEFAULT'
    const message = AI_ERRORS[code] || (err && err.message) || AI_ERRORS.DEFAULT
    const messages = this.data.aiMessages.map((item) =>
      item.id === id
        ? Object.assign({}, item, {
            content: this.pendingText || item.content,
            status: 'error',
            phase: '',
            error: message
          })
        : item
    )
    this.setData({ aiMessages: messages, aiStreaming: false, aiPhase: '' })
    this.scrollAiToBottom()
  },

  onAiRetry() {
    const messages = this.data.aiMessages.slice()
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        const question = messages[i].content
        this.setData({ aiMessages: messages.slice(0, i) })
        this.sendQuestion(question)
        return
      }
    }
  },

  onStopAi() {
    this.stopAi()
    const messages = this.data.aiMessages.map((item) =>
      item.status === 'streaming'
        ? Object.assign({}, item, { status: 'done', phase: '', content: this.pendingText })
        : item
    )
    this.setData({ aiMessages: messages, aiStreaming: false, aiPhase: '' })
  },

  stopAi() {
    if (this.aiAbort) {
      this.aiAbort.abort()
      this.aiAbort = null
    }
  },

  scrollAiToBottom() {
    if (this.scrollTimer) return
    this.scrollTimer = setTimeout(() => {
      this.scrollTimer = null
      this.setData({ aiScrollTop: this.data.aiScrollTop + 9999 })
    }, 60)
  },

  // ── 深度解读 ────────────────────────────────────────────
  onOpenDeep() {
    if (!this.data.vip) {
      this.goMembership('深度解读是会员权益，开通后可查看')
      return
    }
    this.setData({ aiOpen: true, aiMode: 'deep' })
    if (this.data.deepText) return
    this.deepPending = ''
    this.deepAbortFn = red.deepInterpret(this.data.card, {
      onFrame: (frame) => {
        if (frame.t !== 'delta' || !frame.text) return
        this.deepPending += frame.text
        if (this.deepTimer) return
        this.deepTimer = setTimeout(() => {
          this.deepTimer = null
          this.setData({ deepText: this.deepPending })
        }, 80)
      },
      onDone: () => {
        if (this.deepTimer) {
          clearTimeout(this.deepTimer)
          this.deepTimer = null
        }
        this.setData({ deepText: this.deepPending, deepStreaming: false })
      },
      onError: (err) => {
        const code = (err && err.code) || 'DEFAULT'
        this.setData({
          deepStreaming: false,
          deepError: AI_ERRORS[code] || AI_ERRORS.DEFAULT
        })
      }
    })
    this.setData({ deepStreaming: true, deepError: '' })
  },

  deepAbort() {
    if (this.deepAbortFn) {
      this.deepAbortFn.abort()
      this.deepAbortFn = null
    }
  },

  onComicLocked() {
    this.goMembership('模板漫画是会员权益，开通后可查看全部画面')
  },

  goMembership(reason) {
    const text = typeof reason === 'string' ? reason : ''
    if (text) wx.showToast({ title: text, icon: 'none' })
    wx.navigateTo({ url: '/subpkg-mine/pages/membership/membership' })
  },

  onOpenSource() {
    wx.showToast({ title: '来源信息已列在卡片下方', icon: 'none' })
  },

  onOpenRelated(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.redirectTo({ url: '/subpkg-diary/pages/detail/detail?id=' + id })
  },

  onShareAppMessage() {
    const card = this.data.card
    return {
      title: card ? '红色知识日记 · ' + card.title : '红色知识日记',
      path: '/subpkg-diary/pages/detail/detail?id=' + this.cardId
    }
  },

  onNoop() {}
})
