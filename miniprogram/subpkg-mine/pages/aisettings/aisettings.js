const aiSettings = require('../../../services/aiSettings')
const auth = require('../../../services/auth')

/** 常见端点的预填，减少现场手输出错 */
const PRESETS = [
  { key: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' },
  { key: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com', model: 'gpt-4o-mini' },
  { key: 'siliconflow', label: '硅基流动', baseUrl: 'https://api.siliconflow.cn', model: 'deepseek-ai/DeepSeek-V3' },
  { key: 'custom', label: '自建 / 其他', baseUrl: '', model: '' }
]

Page({
  data: {
    presets: PRESETS,
    form: {
      baseUrl: '',
      model: '',
      path: '/v1/chat/completions',
      apiKey: '',
      enabled: false
    },
    // 服务端回显：hint 是掩码，绝不回传明文；billing 表明是否免平台额度
    remote: { configured: false, hint: '', billing: 'platform', lastOkAt: '', lastError: '' },
    offline: false,
    showKey: false,
    loading: true,
    saving: false,
    testing: false,
    testResult: null
  },

  onLoad() {
    this.load()
  },

  onShow() {
    if (!this.data.loading) this.load()
  },

  load() {
    if (!auth.isRemote()) {
      this.setData({ loading: false, offline: true, 'remote.configured': false, 'remote.hint': '' })
      return Promise.resolve()
    }
    this.setData({ offline: false })
    return aiSettings
      .getMine()
      .then((data) => {
        this.setData({
          loading: false,
          remote: {
            configured: !!data.configured,
            hint: data.hint || '',
            billing: data.billing || 'platform',
            lastOkAt: data.lastOkAt || '',
            lastError: data.lastError || ''
          },
          form: {
            baseUrl: data.baseUrl || '',
            model: data.model || '',
            path: data.path || '/v1/chat/completions',
            // 明文输入框永远留空：改配置时按需重填，不重填就沿用已存的值
            apiKey: '',
            enabled: !!data.enabled
          }
        })
      })
      .catch((err) => {
        this.setData({ loading: false })
        wx.showToast({ title: err.message || '读取配置失败', icon: 'none' })
      })
  },

  onPreset(e) {
    const key = e.currentTarget.dataset.key
    const preset = PRESETS.filter((p) => p.key === key)[0]
    if (!preset) return
    this.setData({ 'form.baseUrl': preset.baseUrl, 'form.model': preset.model })
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    if (!field) return
    const patch = {}
    patch['form.' + field] = e.detail.value
    this.setData(patch)
  },

  onToggleKey() {
    this.setData({ showKey: !this.data.showKey })
  },

  onToggleEnabled() {
    this.setData({ 'form.enabled': !this.data.form.enabled })
  },

  guard() {
    if (!auth.isRemote()) {
      wx.showToast({ title: '请先联网并完成登录', icon: 'none' })
      return false
    }
    return true
  },

  validate() {
    const form = this.data.form
    if (!/^https?:\/\/.+/.test(form.baseUrl)) {
      wx.showToast({ title: '接口地址需要 http(s):// 开头', icon: 'none' })
      return false
    }
    if (!form.model) {
      wx.showToast({ title: '请填写模型名', icon: 'none' })
      return false
    }
    if (!form.apiKey && !this.data.remote.configured) {
      wx.showToast({ title: '请填写 API Key', icon: 'none' })
      return false
    }
    return true
  },

  onTest() {
    if (this.data.testing || !this.guard()) return
    if (!this.validate()) return
    this.setData({ testing: true, testResult: null })
    aiSettings
      .testMine(this.data.form)
      .then((data) => {
        this.setData({
          testing: false,
          testResult: {
            ok: !!data.ok,
            text: data.ok ? `连接成功 · ${data.latencyMs}ms · 模型 ${data.model}` : data.error || '连接失败',
            reply: data.reply || ''
          }
        })
      })
      .catch((err) => {
        this.setData({ testing: false, testResult: { ok: false, text: err.message || '测试失败' } })
      })
  },

  onSave() {
    if (this.data.saving || !this.guard()) return
    if (!this.validate()) return
    this.setData({ saving: true })
    aiSettings
      .saveMine(this.data.form)
      .then((data) => {
        this.setData({
          saving: false,
          'remote.configured': !!data.configured,
          'remote.hint': data.hint || '',
          'remote.billing': data.billing || 'platform',
          'form.apiKey': ''
        })
        wx.showToast({
          title: data.enabled ? '已启用，不扣平台次数' : '已保存',
          icon: 'none'
        })
      })
      .catch((err) => {
        this.setData({ saving: false })
        wx.showToast({ title: err.message || '保存失败', icon: 'none' })
      })
  },

  onClearKey() {
    if (!this.guard()) return
    wx.showModal({
      title: '清除自带 Key',
      content: '清除后将改用平台 Key，并恢复按次数计费。',
      confirmText: '清除',
      confirmColor: '#A32B22',
      success: (res) => {
        if (!res.confirm) return
        aiSettings
          .clearMine()
          .then(() => {
            wx.showToast({ title: '已恢复平台计费', icon: 'none' })
            this.load()
          })
          .catch((err) => wx.showToast({ title: err.message || '操作失败', icon: 'none' }))
      }
    })
  }
})
