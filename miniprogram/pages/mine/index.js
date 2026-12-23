const config = require('../../config')
const auth = require('../../services/auth')
const account = require('../../services/account')
const entitlement = require('../../services/entitlement')
const sync = require('../../services/sync')
const invite = require('../../services/invite')
const aiSettings = require('../../services/aiSettings')

Page({
  data: {
    version: config.VERSION,
    webChatUrl: config.WEB_CHAT_URL,
    account: { state: 'guest', maskedPhone: '', remote: false },
    quota: { remaining: null, limit: 0, text: '正在读取…' },
    vipText: '免费版',
    isVip: false,
    deletion: { cooling: false, deleteAfter: '' },
    sync: { busy: false, text: '仅保存在本机', note: '', canSync: false },
    invite: { code: '', invited: 0, rewardQuota: 10, input: '', binding: false, showForm: false },
    bindModal: { show: false, phone: '', code: '', sending: false, cooldown: 0, binding: false, devCode: '' },
    aiStatus: { text: '未配置', configured: false, enabled: false },
    exporting: false,
    busy: false
  },

  onShow() {
    this.refresh()
    this.refreshAiStatus()
  },

  onUnload() {
    if (this.timer) clearInterval(this.timer)
  },

  refresh() {
    const session = auth.ensureSession().then((s) => s).catch(() => auth.getSession())
    return session.then(() => {
      const s = auth.getSession() || {}
      const user = s.user || {}
      this.setData({
        account: {
          state: user.status === 'formal' ? 'formal' : 'guest',
          maskedPhone: s.phoneMasked || user.phone || '',
          remote: auth.isRemote(),
          nickname: user.nickname || ''
        }
      })
      if (!auth.isRemote()) {
        // 把真实失败原因带出来，而不是统一显示「未连接服务端」
        const why = auth.loginErrorText && auth.loginErrorText()
        this.setData({
          quota: { remaining: null, limit: 0, text: why ? '未连接服务端：' + why : '未连接服务端' },
          vipText: '离线模式',
          sync: { busy: false, text: '离线模式', note: '联网并绑定手机号后可用', canSync: false }
        })
        return null
      }
      return Promise.all([
        // 捕获错误而不是丢掉：额度读取失败时必须能看出是超时、401 还是返回体异常
        entitlement.getOverview().catch((e) => {
          this.overviewError = e
          return null
        }),
        account.deletionStatus().catch(() => ({ cooling: false }))
      ]).then(([overview, deletion]) => {
        const quota = entitlement.aiQuota(overview)
        const vip = entitlement.isVip(overview)
        // 拼出失败原因：请求失败 → 显示错误码/状态码；请求成功但没数据 → 显示条数
        let failText = '额度读取失败'
        if (!overview) {
          const e = this.overviewError
          const raw = String((e && (e.errMsg || e.message)) || '')
          if (/url not in domain list/i.test(raw)) failText = '额度读取失败：域名未加入白名单'
          else if (/timeout/i.test(raw)) failText = '额度读取失败：请求超时'
          else if (e && e.statusCode) failText = `额度读取失败：服务端返回 ${e.statusCode}`
          else if (raw) failText = '额度读取失败：' + raw.slice(0, 40)
        } else {
          failText = `额度读取失败：返回 ${((overview && overview.items) || []).length} 项，无 ai_chat`
        }
        this.overviewError = null
        this.setData({
          isVip: !!vip,
          quota: quota
            ? {
                remaining: quota.remaining,
                limit: quota.limit,
                unit: quota.unit,
                // 会员按 token 池折算成「次」，同时把 token 用量写在括号里，
                // 避免学生看到一个陌生的 token 数字却不知道还剩多少
                text:
                  quota.unit === 'token'
                    ? `今日 AI 约剩 ${quota.remaining} 次（${Math.round(quota.tokenUsed / 1000)}k / ${Math.round(quota.tokenLimit / 1000)}k token）`
                    : quota.remaining === null
                      ? '不限次数'
                      : `今日还剩 ${quota.remaining} / ${quota.limit} 次`
              }
            : { remaining: null, limit: 0, text: failText },
          vipText: vip && entitlement.vipValidTo(overview)
            ? `会员至 ${String(entitlement.vipValidTo(overview)).slice(0, 10)}`
            : '免费版',
          deletion: {
            cooling: !!(deletion && deletion.cooling),
            deleteAfter: (deletion && deletion.deleteAfter) || ''
          }
        })
        this.refreshSync(!!vip)
        this.refreshInvite()
      })
    })
  },

  onMembership() {
    wx.navigateTo({ url: '/subpkg-mine/pages/membership/membership' })
  },

  onAiSettings() {
    wx.navigateTo({ url: '/subpkg-mine/pages/aisettings/aisettings' })
  },

  /** 只读回显自带 Key 状态 */
  refreshAiStatus() {
    if (!auth.isRemote()) {
      this.setData({ aiStatus: { text: '未连接服务端', configured: false, enabled: false } })
      return
    }
    aiSettings
      .getMine()
      .then((data) => {
        let text = '未配置，使用平台 Key'
        if (data.billing === 'byok') text = `我的 Key · 不扣次数（${data.hint || '已配置'}）`
        else if (data.configured) text = `已保存未启用 · ${data.hint || ''}`
        this.setData({
          aiStatus: { text: text, configured: !!data.configured, enabled: data.billing === 'byok' }
        })
      })
      .catch(() => {
        this.setData({ aiStatus: { text: '未配置，使用平台 Key', configured: false, enabled: false } })
      })
  },

  // 网页版答疑入口：地址来自 config.WEB_CHAT_URL（留空则入口不显示）
  onWebChat() {
    const url = config.WEB_CHAT_URL
    if (!url) {
      wx.showToast({ title: '暂未配置网页地址', icon: 'none' })
      return
    }
    wx.navigateTo({ url: '/pages/webchat/index?url=' + encodeURIComponent(url) })
  },

  /* ---------- 云同步 / 邀请 ---------- */

  refreshSync(vip) {
    const formal = this.data.account.state === 'formal'
    const summary = sync.localSummary()
    let text = '仅保存在本机'
    let note = `本机共 ${summary.total} 条学习记录`
    let canSync = false

    if (!auth.isRemote()) {
      text = '离线模式'
      note = '联网并绑定手机号后可用'
    } else if (!formal) {
      text = '绑定手机号后可用'
      note = '不绑定不影响免费功能'
    } else if (!vip) {
      text = '会员权益'
      note = '开通会员后跨设备同步'
    } else {
      canSync = true
      text = '可同步'
      note = '按记录合并，冲突以最后修改为准'
    }

    this.setData({ sync: { busy: this.data.sync.busy, text, note, canSync } })

    if (!canSync) return
    sync
      .status()
      .then((data) => {
        const total = Number(data.total || 0)
        this.setData({
          'sync.text': total ? `已同步 ${total} 条` : '尚无云端记录',
          'sync.note': data.lastSyncAt
            ? `最近同步 ${String(data.lastSyncAt).slice(0, 10)}`
            : '首次同步会创建云端副本'
        })
      })
      .catch(() => {})
  },

  refreshInvite() {
    if (!auth.isRemote()) return
    invite
      .getMine()
      .then((data) => {
        this.setData({
          'invite.code': data.code || '',
          'invite.invited': Number(data.invited || 0),
          'invite.rewardQuota': Number(data.rewardQuota || 10),
          'invite.showForm': Number(data.invited || 0) === 0
        })
      })
      .catch(() => {})
  },

  onSync() {
    if (this.data.sync.busy) return
    if (!auth.isRemote()) {
      wx.showToast({ title: '请联网后再同步', icon: 'none' })
      return
    }
    if (this.data.account.state !== 'formal') {
      wx.showModal({
        title: '先绑定手机号',
        content: '云同步需要正式账号，绑定手机号后才能跨设备恢复学习记录。',
        confirmText: '去绑定',
        success: (res) => {
          if (res.confirm) this.openManual()
        }
      })
      return
    }
    if (!this.data.isVip) {
      wx.showModal({
        title: '云同步是会员权益',
        content: '开通会员后可同步错题、心得、收藏、打卡、书架与书库笔记。',
        confirmText: '了解会员',
        success: (res) => {
          if (res.confirm) this.onMembership()
        }
      })
      return
    }
    this.setData({ 'sync.busy': true })
    sync
      .syncNow()
      .then((result) => {
        this.setData({ 'sync.busy': false })
        wx.showToast({
          title: `同步完成：上传 ${result.accepted}，下载 ${result.applied}`,
          icon: 'none'
        })
        this.refreshSync(true)
      })
      .catch((err) => {
        this.setData({ 'sync.busy': false })
        wx.showToast({ title: err.message || '同步失败，请重试', icon: 'none' })
      })
  },

  onCopyInvite() {
    const code = this.data.invite.code
    if (!code) return
    wx.setClipboardData({ data: code, success: () => wx.showToast({ title: '邀请码已复制', icon: 'none' }) })
  },

  onToggleInviteForm() {
    this.setData({ 'invite.showForm': !this.data.invite.showForm })
  },

  onInviteInput(e) {
    this.setData({ 'invite.input': String(e.detail.value || '').toUpperCase() })
  },

  onBindInvite() {
    const code = String(this.data.invite.input || '').trim()
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      wx.showToast({ title: '请输入 6 位邀请码', icon: 'none' })
      return
    }
    if (this.data.invite.binding) return
    this.setData({ 'invite.binding': true })
    invite
      .bind(code)
      .then((data) => {
        this.setData({ 'invite.binding': false, 'invite.input': '' })
        wx.showModal({
          title: '邀请码已绑定',
          content: `你和邀请人各获得 ${data.rewardQuota || 10} 次 AI 额度，已计入次数包。`,
          showCancel: false
        })
        this.refresh()
      })
      .catch((err) => {
        this.setData({ 'invite.binding': false })
        wx.showToast({ title: err.message || '绑定失败', icon: 'none' })
      })
  },

  /* ---------- 绑定手机号：一键授权 + 手动短信兜底 ---------- */

  onGetPhone(e) {
    const detail = (e && e.detail) || {}
    if (detail.code) {
      this.setData({ busy: true })
      account
        .bindWithWxCode(detail.code)
        .then(() => {
          wx.showToast({ title: '已绑定', icon: 'success' })
          this.setData({ busy: false })
          this.refresh()
        })
        .catch((err) => {
          this.setData({ busy: false })
          if (err.code === 'PHONE_DENIED') {
            this.openManual()
            return
          }
          wx.showToast({ title: err.message || '绑定失败', icon: 'none' })
        })
      return
    }
    // 用户拒绝授权：不阻断，提供手动输入
    this.openManual()
  },

  openManual() {
    this.setData({
      bindModal: Object.assign({}, this.data.bindModal, { show: true, cooldown: 0, devCode: '' })
    })
  },

  closeManual() {
    this.setData({ bindModal: Object.assign({}, this.data.bindModal, { show: false }) })
  },

  onPhoneInput(e) {
    this.setData({ 'bindModal.phone': e.detail.value })
  },

  onCodeInput(e) {
    this.setData({ 'bindModal.code': e.detail.value })
  },

  onSendCode() {
    const phone = (this.data.bindModal.phone || '').trim()
    if (!/^1[3-9]\d{9}$/.test(phone)) {
      wx.showToast({ title: '请输入正确的手机号', icon: 'none' })
      return
    }
    if (this.data.bindModal.cooldown > 0) return
    this.setData({ 'bindModal.sending': true })
    account
      .sendSmsCode(phone)
      .then((data) => {
        this.setData({ 'bindModal.sending': false, 'bindModal.devCode': (data && data.devCode) || '' })
        this.startCooldown(60)
        wx.showToast({ title: '验证码已发送', icon: 'none' })
      })
      .catch((err) => {
        this.setData({ 'bindModal.sending': false })
        wx.showToast({ title: err.message || '发送失败', icon: 'none' })
      })
  },

  startCooldown(seconds) {
    if (this.timer) clearInterval(this.timer)
    this.setData({ 'bindModal.cooldown': seconds })
    this.timer = setInterval(() => {
      const next = (this.data.bindModal.cooldown || 0) - 1
      this.setData({ 'bindModal.cooldown': next > 0 ? next : 0 })
      if (next <= 0) {
        clearInterval(this.timer)
        this.timer = null
      }
    }, 1000)
  },

  onSubmitManual() {
    const { phone, code, binding } = this.data.bindModal
    if (binding) return
    if (!/^1[3-9]\d{9}$/.test((phone || '').trim())) {
      wx.showToast({ title: '请输入正确的手机号', icon: 'none' })
      return
    }
    if (!/^\d{6}$/.test((code || '').trim())) {
      wx.showToast({ title: '请输入 6 位验证码', icon: 'none' })
      return
    }
    this.setData({ 'bindModal.binding': true })
    account
      .bindWithSms(phone.trim(), code.trim())
      .then(() => {
        this.setData({ 'bindModal.binding': false, 'bindModal.show': false })
        wx.showToast({ title: '已绑定', icon: 'success' })
        this.refresh()
      })
      .catch((err) => {
        this.setData({ 'bindModal.binding': false })
        wx.showToast({ title: err.message || '验证失败', icon: 'none' })
      })
  },

  /* ---------- 导出 / 隐私 / 客服 / 注销 ---------- */

  onExport() {
    if (!auth.isRemote()) {
      wx.showToast({ title: '请联网后再导出', icon: 'none' })
      return
    }
    wx.showModal({
      title: '导出学习记录',
      content: '将生成问答、错题、日记等数据的导出任务，完成后可在下载有效期内获取。',
      confirmText: '生成导出',
      success: (res) => {
        if (!res.confirm) return
        this.setData({ exporting: true })
        account
          .exportData()
          .then((data) => {
            this.setData({ exporting: false })
            wx.showModal({
              title: '已生成导出任务',
              content: `任务号：${data.jobId || '-'}\n状态：${data.status || 'processing'}\n下载链接 7 天内有效。`,
              showCancel: false
            })
          })
          .catch((err) => {
            this.setData({ exporting: false })
            wx.showToast({ title: err.message || '导出失败', icon: 'none' })
          })
      }
    })
  },

  onPrivacy() {
    wx.navigateTo({ url: '/subpkg-legal/pages/agreement/agreement?type=privacy' })
  },

  onContact() {
    wx.showModal({
      title: '客服与退款',
      content: '未使用的权益 7 天内可申请退款。请在小程序后台客服或官方渠道留言，并附订单号。',
      showCancel: false
    })
  },

  onDelete() {
    wx.showModal({
      title: '注销账号',
      content: '注销后 7 天冷静期内可撤销；到期将删除账号与学习数据，订单按法规留存。是否继续？',
      confirmText: '申请注销',
      confirmColor: '#A32B22',
      success: (res) => {
        if (!res.confirm) return
        this.setData({ busy: true })
        account
          .requestDeletion()
          .then(() => {
            this.setData({ busy: false })
            wx.showToast({ title: '已提交注销', icon: 'none' })
            this.refresh()
          })
          .catch((err) => {
            this.setData({ busy: false })
            wx.showToast({ title: err.message || '提交失败', icon: 'none' })
          })
      }
    })
  },

  onCancelDelete() {
    this.setData({ busy: true })
    account
      .cancelDeletion()
      .then(() => {
        this.setData({ busy: false })
        wx.showToast({ title: '已撤销注销', icon: 'success' })
        this.refresh()
      })
      .catch((err) => {
        this.setData({ busy: false })
        wx.showToast({ title: err.message || '撤销失败', icon: 'none' })
      })
  }
})
