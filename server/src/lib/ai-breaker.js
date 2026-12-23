/**
 * AI 上游熔断器单例。路由与健康检查共用同一个状态。
 */
const config = require('../config')
const { createBreaker } = require('./circuit')

module.exports = createBreaker({
  name: 'ai',
  threshold: config.circuit.aiThreshold,
  cooldownMs: config.circuit.aiCooldownMs
})
