Component({
  properties: {
    rows: { type: Number, value: 3 },
    avatar: { type: Boolean, value: false }
  },

  data: {
    widths: [96, 100, 78]
  },

  lifetimes: {
    attached() {
      this.buildWidths()
    }
  },

  observers: {
    rows() {
      this.buildWidths()
    }
  },

  methods: {
    buildWidths() {
      const base = [96, 100, 78, 92, 64, 86]
      const n = Math.max(1, Math.min(this.data.rows || 3, base.length))
      this.setData({ widths: base.slice(0, n) })
    }
  }
})
