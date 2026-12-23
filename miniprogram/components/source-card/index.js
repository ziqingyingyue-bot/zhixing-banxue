Component({
  properties: {
    source: { type: Object, value: null },
    compact: { type: Boolean, value: false }
  },

  data: {
    meta: ''
  },

  observers: {
    source(value) {
      if (!value) {
        this.setData({ meta: '' })
        return
      }
      const meta = [value.publisher, value.edition].filter(Boolean).join(' · ')
      this.setData({ meta })
    }
  }
})
