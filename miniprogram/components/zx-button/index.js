Component({
  properties: {
    text: { type: String, value: '' },
    type: { type: String, value: 'primary' },
    size: { type: String, value: 'md' },
    block: { type: Boolean, value: false },
    disabled: { type: Boolean, value: false },
    loading: { type: Boolean, value: false },
    openType: { type: String, value: '' }
  },

  methods: {
    onTap() {
      if (this.data.disabled || this.data.loading) return
      this.triggerEvent('tap')
    },
    onGetPhone(e) {
      this.triggerEvent('getphonenumber', e.detail || {})
    },
    onChooseAvatar(e) {
      this.triggerEvent('chooseavatar', e.detail || {})
    },
    onContact(e) {
      this.triggerEvent('contact', e.detail || {})
    }
  }
})
