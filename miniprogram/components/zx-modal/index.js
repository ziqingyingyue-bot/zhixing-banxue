Component({
  options: { multipleSlots: true },

  properties: {
    show: { type: Boolean, value: false },
    title: { type: String, value: '' },
    desc: { type: String, value: '' },
    maskClosable: { type: Boolean, value: true }
  },

  methods: {
    noop() {},
    onMaskTap() {
      if (this.data.maskClosable) this.triggerEvent('close')
    }
  }
})
