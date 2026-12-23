/**
 * AI 设置（端点 / 模型 / API Key）。
 *
 * 两种模式，用户自己选：
 * - 平台 Key：用全站统一的 Key，按额度计次（免费每天 20 次等）。
 * - 自带 Key（BYOK）：填自己的 Key，成本自付，**不扣平台额度**。
 *
 * 边界：
 * - Key 只提交给服务端加密保存，本机不留明文，页面回显的是服务端给的掩码；
 * - 保存与测试都要求已登录服务端；离线时直接给出说明，不做假成功；
 * - 连接测试用「本次输入的值」，不落库，测通了再保存。
 */
const api = require('./api')
const auth = require('./auth')

function requireRemote() {
  if (auth.isRemote()) return null
  const err = new Error('未连接服务端，无法配置 AI 端点')
  err.code = 'OFFLINE'
  return err
}

/** 读取「我的」自带 Key 配置（含掩码 hint、billing 计费方式） */
function getMine() {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  return api.get('/api/settings/my-ai/ai').then((body) => body.data)
}

/**
 * 保存「我的」自带 Key。
 * @param {{baseUrl:string, model:string, path?:string, apiKey?:string, enabled?:boolean}} input
 *   apiKey 留空表示保持原值。
 */
function saveMine(input) {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  const payload = {
    baseUrl: String((input && input.baseUrl) || '').trim(),
    model: String((input && input.model) || '').trim(),
    path: (input && input.path) || '',
    enabled: !!(input && input.enabled)
  }
  const key = String((input && input.apiKey) || '').trim()
  if (key) payload.apiKey = key
  return api.post('/api/settings/my-ai/ai', payload).then((body) => body.data)
}

/** 清除自带 Key，回到平台额度计费 */
function clearMine() {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  return api.del('/api/settings/my-ai/ai').then((body) => body.data)
}

/** 连接测试：不保存，只验证地址 / Key / 模型是否可用 */
function testMine(input) {
  const err = requireRemote()
  if (err) return Promise.reject(err)
  const payload = {
    baseUrl: String((input && input.baseUrl) || '').trim(),
    model: String((input && input.model) || '').trim(),
    path: (input && input.path) || ''
  }
  const key = String((input && input.apiKey) || '').trim()
  if (key) payload.apiKey = key
  return api.post('/api/settings/my-ai/ai/test', payload).then((body) => body.data)
}

module.exports = { getMine, saveMine, clearMine, testMine }
