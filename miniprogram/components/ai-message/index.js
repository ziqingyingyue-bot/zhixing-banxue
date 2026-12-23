Component({
  properties: {
    message: { type: Object, value: {} }
  },

  methods: {
    onRetry() {
      this.triggerEvent('retry', { id: this.data.message && this.data.message.id })
    }
  }
})
