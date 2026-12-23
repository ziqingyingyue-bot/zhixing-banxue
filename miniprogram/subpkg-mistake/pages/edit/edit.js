const mistake = require('../../../services/mistake')

Page({
  data: {
    subjects: mistake.SUBJECTS,
    errorTypes: mistake.ERROR_TYPES,
    form: {
      stem: '',
      userAnswer: '',
      errorNote: '',
      subject: 'math',
      errorType: '概念不清'
    },
    stemLen: 0,
    submitting: false
  },

  onLoad() {
    this.restoreDraft()
  },

  onUnload() {
    if (!this._submitted) this.persistDraft()
  },

  restoreDraft() {
    const draft = mistake.loadDraft()
    if (!draft || !draft.form) return
    const form = Object.assign({}, this.data.form, draft.form)
    this.setData({ form, stemLen: (form.stem || '').length })
  },

  persistDraft() {
    const form = this.data.form
    if (!form.stem && !form.userAnswer && !form.errorNote) return
    mistake.saveDraft({ form, savedAt: Date.now() })
  },

  onStemInput(e) {
    const stem = e.detail.value
    this.setData({ 'form.stem': stem, stemLen: stem.length })
    this.persistDraft()
  },

  onAnswerInput(e) {
    this.setData({ 'form.userAnswer': e.detail.value })
    this.persistDraft()
  },

  onNoteInput(e) {
    this.setData({ 'form.errorNote': e.detail.value })
    this.persistDraft()
  },

  onSubject(e) {
    this.setData({ 'form.subject': e.currentTarget.dataset.value })
    this.persistDraft()
  },

  onErrorType(e) {
    this.setData({ 'form.errorType': e.currentTarget.dataset.value })
    this.persistDraft()
  },

  onSave() {
    if (this.data.submitting) return
    const form = this.data.form
    if (!form.stem || form.stem.trim().length < 5) {
      wx.showToast({ title: '题目至少写 5 个字', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    this._submitted = true

    try {
      const created = mistake.create({
        subject: form.subject,
        stem: form.stem,
        userAnswer: form.userAnswer,
        errorType: form.errorType,
        errorNote: form.errorNote
      })
      mistake.clearDraft()
      wx.redirectTo({
        url: '/subpkg-mistake/pages/detail/detail?id=' + created.id + '&fresh=1',
        fail: () => {
          this._submitted = false
          this.setData({ submitting: false })
          wx.showToast({ title: '页面跳转失败，请重试', icon: 'none' })
        }
      })
    } catch (err) {
      this._submitted = false
      this.setData({ submitting: false })
      wx.showToast({ title: '保存失败，请重试', icon: 'none' })
    }
  }
})
