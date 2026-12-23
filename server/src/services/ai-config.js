/**
 * AI 端点配置：读取、保存、连接测试。
 *
 * 安全约束（重要，别改坏）：
 * 1. API Key 只在服务端存在：落库前用 AES-256-GCM 加密（复用 phone.key 派生出的独立子密钥），
 *    读取接口只返回掩码 hint，任何响应体、日志、错误信息都不能出现明文 Key。
 * 2. 环境变量优先：DSH_BASE_URL / DSH_API_KEY / DSH_MODEL 一旦配置，就覆盖库里的值，
 *    便于生产用密钥管理下发，避免运维在页面上手填。
 * 3. 未配置 Key 时 enabled 恒为 false，AI 走本地 mock 流，不会把请求打到空地址。
 */
const crypto = require('crypto')
const config = require('../config')
const db = require('../db')
const { AppError } = require('../lib/errors')

const NAME = 'default'
const DEFAULT_PATH = '/v1/chat/completions'

/** 与手机号加密分开的子密钥，避免同一个 key 复用在不同用途上 */
function deriveKey() {
  return crypto.createHash('sha256').update(Buffer.concat([Buffer.from(config.phone.key), Buffer.from('ai-endpoint-key-v1')])).digest()
}

function encryptSecret(plain) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), iv)
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data])
}

function decryptSecret(blob) {
  if (!blob) return ''
  const buf = Buffer.isBuffer(blob) ? blob : Buffer.from(blob)
  if (buf.length < 29) return ''
  const iv = buf.subarray(0, 12)
  const tag = buf.subarray(12, 28)
  const data = buf.subarray(28)
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(), iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  } catch (_) {
    // 密钥轮换后旧密文解不开：当作未配置，不抛错打断请求链路
    return ''
  }
}

/** 掩码：只保留前 3 与后 4 位，长度不足时全遮 */
function maskSecret(key) {
  const str = String(key || '')
  if (!str) return ''
  if (str.length <= 8) return '****'
  return `${str.slice(0, 3)}****${str.slice(-4)}`
}

function normalizeBaseUrl(input) {
  const raw = String(input || '').trim().replace(/\/+$/, '')
  if (!raw) return ''
  let url
  try {
    url = new URL(raw)
  } catch (_) {
    throw new AppError('INVALID_PARAM', '接口地址格式不正确，需要 http(s):// 开头', 400)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AppError('INVALID_PARAM', '接口地址只支持 http/https', 400)
  }
  // 只做开发/自建端点，禁止指向本机回环以外的内网探测由上游自行负责；这里保留 origin + path 前缀
  return raw
}

function normalizePath(input) {
  const raw = String(input || '').trim()
  if (!raw) return DEFAULT_PATH
  const path = raw.startsWith('/') ? raw : `/${raw}`
  if (path.length > 120) throw new AppError('INVALID_PARAM', '补全路径过长', 400)
  return path
}

/** 库里的原始行（含密文），仅本模块内部使用 */
async function readRow() {
  try {
    return await db.queryOne('SELECT * FROM ai_endpoint_config WHERE name = ? LIMIT 1', [NAME])
  } catch (err) {
    // 迁移 013 未执行时不阻断启动，按「未配置」处理
    if (err && err.code === 'ER_NO_SUCH_TABLE') return null
    throw err
  }
}

/**
 * 解析出当前生效的运行时配置。
 * 优先级：环境变量 > 数据库 > config 默认值。
 * @returns {{configured:boolean, enabled:boolean, baseUrl:string, model:string, path:string,
 *            apiKey:string, temperature:number, maxTokens:number, source:'env'|'db'|'none',
 *            hint:string, lastOkAt:any, lastError:string}}
 */
async function resolve() {
  const row = await readRow()
  const dbKey = row ? decryptSecret(row.api_key_enc) : ''
  const envKey = config.dsh.apiKey
  const envBase = config.dsh.baseUrl

  const baseUrl = envBase || (row && row.base_url) || ''
  const apiKey = envKey || dbKey
  const model = envKey || envBase ? config.dsh.model : (row && row.model) || config.dsh.model
  const path = envKey || envBase ? config.dsh.path : (row && row.path) || config.dsh.path
  const source = envKey || envBase ? 'env' : apiKey || baseUrl ? 'db' : 'none'

  return {
    configured: !!(baseUrl && apiKey),
    enabled: !!(row && row.enabled) && !!(baseUrl && apiKey),
    baseUrl,
    model,
    path,
    apiKey,
    temperature: row ? Number(row.temperature) : config.dsh.temperature,
    maxTokens: row ? Number(row.max_tokens) : config.dsh.maxTokens,
    source,
    hint: envKey ? maskSecret(envKey) : row ? row.api_key_hint : '',
    lastOkAt: row ? row.last_ok_at : null,
    lastError: row ? row.last_error : ''
  }
}

/** 给前端看的视图：绝不包含明文 Key */
function publicView(runtime) {
  return {
    configured: runtime.configured,
    enabled: runtime.enabled,
    baseUrl: runtime.baseUrl,
    model: runtime.model,
    path: runtime.path,
    hint: runtime.hint,
    source: runtime.source,
    temperature: runtime.temperature,
    maxTokens: runtime.maxTokens,
    lastOkAt: runtime.lastOkAt,
    lastError: runtime.lastError,
    // 环境变量托管时页面只读，避免两处配置打架
    locked: runtime.source === 'env'
  }
}

/** 空端点不应被测试通过：先挡住明显错误，节省一次外部请求 */
function assertUsable(runtime) {
  if (!runtime.baseUrl) throw new AppError('INVALID_PARAM', '请先填写接口地址', 400)
  if (!runtime.apiKey) throw new AppError('INVALID_PARAM', '请先填写 API Key', 400)
}

/**
 * 保存配置。apiKey 留空表示「保持原值不变」，方便只改模型时不重填 Key。
 * @returns {Promise<object>} publicView
 */
async function save(input = {}) {
  const baseUrl = normalizeBaseUrl(input.baseUrl)
  const path = normalizePath(input.path)
  const model = String(input.model || '').trim().slice(0, 128)
  const rawKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : ''
  if (rawKey && (rawKey.length < 8 || rawKey.length > 512)) {
    throw new AppError('INVALID_PARAM', 'API Key 长度不合法（8~512 字符）', 400)
  }
  if (!model) throw new AppError('INVALID_PARAM', '请填写模型名，如 deepseek-chat', 400)

  const temperature = Number.isFinite(Number(input.temperature)) ? Math.min(2, Math.max(0, Number(input.temperature))) : 0.6
  const maxTokens = Number.isFinite(Number(input.maxTokens)) ? Math.min(8000, Math.max(64, Number(input.maxTokens))) : 800

  const existing = await readRow()
  const keyEnc = rawKey ? encryptSecret(rawKey) : existing ? existing.api_key_enc : null
  const hint = rawKey ? maskSecret(rawKey) : existing ? existing.api_key_hint : ''
  const enabled = typeof input.enabled === 'boolean' ? input.enabled : !!(existing && existing.enabled)
  // 没有 Key 却要求启用：拒绝，避免线上把请求打到必然 401 的端点
  if (enabled && !keyEnc) throw new AppError('INVALID_PARAM', '未填写 API Key，不能启用真实上游', 400)

  if (existing) {
    await db.query(
      `UPDATE ai_endpoint_config
          SET base_url = ?, model = ?, path = ?, api_key_enc = ?, api_key_hint = ?,
              temperature = ?, max_tokens = ?, enabled = ?, last_error = ''
        WHERE name = ?`,
      [baseUrl, model, path, keyEnc, hint, temperature, maxTokens, enabled ? 1 : 0, NAME]
    )
  } else {
    await db.query(
      `INSERT INTO ai_endpoint_config
         (name, base_url, model, path, api_key_enc, api_key_hint, temperature, max_tokens, enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [NAME, baseUrl, model, path, keyEnc, hint, temperature, maxTokens, enabled ? 1 : 0]
    )
  }
  return publicView(await resolve())
}

/** 记录一次连接测试的结果（不写入 Key） */
async function recordProbe({ ok, error }, table = 'ai_endpoint_config', where = 'name = ?', whereParams = [NAME]) {
  try {
    await db.query(
      `UPDATE ${table} SET last_ok_at = IF(?, NOW(), last_ok_at), last_error = ? WHERE ${where}`,
      [ok ? 1 : 0, String(error || '').slice(0, 250), ...whereParams]
    )
  } catch (_) {
    // 记录失败不影响测试结果返回
  }
}

// ── 用户自带 Key（BYOK） ─────────────────────────────────────
//
// 规则：用户自己配了并启用 Key → 用他的 Key 调上游，且不扣平台额度
//       （成本由用户自己承担，平台没有付出）。
// 未配置 → 回落到全局配置，正常扣额度。

async function readUserRow(openid) {
  try {
    return await db.queryOne('SELECT * FROM user_ai_endpoints WHERE openid = ? LIMIT 1', [openid])
  } catch (err) {
    // 迁移 016 未执行时不阻断，按「没有个人配置」处理
    if (err && err.code === 'ER_NO_SUCH_TABLE') return null
    throw err
  }
}

/**
 * 解析某个用户「自己」的端点配置。没启用时返回 null。
 * @returns {{baseUrl,model,path,apiKey,temperature,maxTokens}|null}
 */
async function resolveUser(openid) {
  if (!openid) return null
  const row = await readUserRow(openid)
  if (!row || !row.enabled) return null
  const apiKey = decryptSecret(row.api_key_enc)
  if (!apiKey || !row.base_url) return null
  return {
    baseUrl: row.base_url,
    model: row.model || config.dsh.model,
    path: row.path || DEFAULT_PATH,
    apiKey,
    temperature: Number(row.temperature),
    maxTokens: Number(row.max_tokens)
  }
}

/** 用户级视图：给前端看，不含明文 Key */
async function publicUserView(openid) {
  const row = await readUserRow(openid)
  if (!row) {
    return {
      configured: false,
      enabled: false,
      baseUrl: '',
      model: '',
      path: DEFAULT_PATH,
      hint: '',
      temperature: 0.6,
      maxTokens: 800,
      lastOkAt: null,
      lastError: '',
      // 是否正在用自带 Key 免额度
      billing: 'platform'
    }
  }
  const enabled = !!row.enabled && !!decryptSecret(row.api_key_enc)
  return {
    configured: !!decryptSecret(row.api_key_enc),
    enabled,
    baseUrl: row.base_url,
    model: row.model,
    path: row.path,
    hint: row.api_key_hint,
    temperature: Number(row.temperature),
    maxTokens: Number(row.max_tokens),
    lastOkAt: row.last_ok_at,
    lastError: row.last_error,
    // 给前端显示：用自己的 Key 时不扣平台额度
    billing: enabled ? 'byok' : 'platform'
  }
}

/** 保存用户自带配置；apiKey 留空表示保持原值不变 */
async function saveUser(openid, input = {}) {
  const baseUrl = normalizeBaseUrl(input.baseUrl)
  const path = normalizePath(input.path)
  const model = String(input.model || '').trim().slice(0, 128)
  const rawKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : ''
  if (rawKey && (rawKey.length < 8 || rawKey.length > 512)) {
    throw new AppError('INVALID_PARAM', 'API Key 长度不合法（8~512 字符）', 400)
  }
  if (!model) throw new AppError('INVALID_PARAM', '请填写模型名，如 deepseek-chat', 400)

  const temperature = Number.isFinite(Number(input.temperature))
    ? Math.min(2, Math.max(0, Number(input.temperature)))
    : 0.6
  const maxTokens = Number.isFinite(Number(input.maxTokens))
    ? Math.min(8000, Math.max(64, Number(input.maxTokens)))
    : 800

  const existing = await readUserRow(openid)
  const keyEnc = rawKey ? encryptSecret(rawKey) : existing ? existing.api_key_enc : null
  const hint = rawKey ? maskSecret(rawKey) : existing ? existing.api_key_hint : ''
  const enabled = typeof input.enabled === 'boolean' ? input.enabled : !!(existing && existing.enabled)
  if (enabled && !keyEnc) throw new AppError('INVALID_PARAM', '未填写 API Key，不能启用自带 Key', 400)

  if (existing) {
    await db.query(
      `UPDATE user_ai_endpoints
          SET base_url = ?, model = ?, path = ?, api_key_enc = ?, api_key_hint = ?,
              temperature = ?, max_tokens = ?, enabled = ?, last_error = ''
        WHERE openid = ?`,
      [baseUrl, model, path, keyEnc, hint, temperature, maxTokens, enabled ? 1 : 0, openid]
    )
  } else {
    await db.query(
      `INSERT INTO user_ai_endpoints
         (openid, base_url, model, path, api_key_enc, api_key_hint, temperature, max_tokens, enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [openid, baseUrl, model, path, keyEnc, hint, temperature, maxTokens, enabled ? 1 : 0]
    )
  }
  return publicUserView(openid)
}

/** 清除用户自带 Key（回到使用平台额度） */
async function clearUser(openid) {
  await db.query('DELETE FROM user_ai_endpoints WHERE openid = ?', [openid])
  return publicUserView(openid)
}

module.exports = {
  NAME,
  DEFAULT_PATH,
  resolve,
  resolveUser,
  publicView,
  publicUserView,
  save,
  saveUser,
  clearUser,
  assertUsable,
  recordProbe,
  maskSecret,
  encryptSecret,
  decryptSecret,
  normalizeBaseUrl,
  normalizePath
}
