/**
 * 环境配置：启动即校验，避免生产才发现密钥缺失。
 * 开发环境允许对非支付项使用兜底值；支付项在 PAY_MOCK=0 时强制要求。
 */
const path = require('path')
const crypto = require('crypto')

require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') })

const env = process.env
const isProd = env.NODE_ENV === 'production'

function required(name, devFallback) {
  const value = env[name] || devFallback
  if (!value) throw new Error(`[config] 缺少环境变量 ${name}`)
  if (isProd && !env[name]) throw new Error(`[config] 生产环境必须显式配置 ${name}`)
  return value
}

const jwtSecret = required('JWT_SECRET', 'dev-only-change-me-0123456789abcdef')
const payMock = String(env.PAY_MOCK || '1') === '1'
// 默认开发用本地流式适配器；生产必须显式 AI_MOCK=0 并配置 DSH。
const aiMock = String(env.AI_MOCK || (isProd ? '0' : '1')) === '1'

function phoneKey() {
  if (env.PHONE_ENC_KEY) {
    const buf = Buffer.from(env.PHONE_ENC_KEY, 'base64')
    if (buf.length !== 32) throw new Error('[config] PHONE_ENC_KEY 必须是 32 字节 base64')
    return buf
  }
  if (isProd) throw new Error('[config] 生产环境必须配置 PHONE_ENC_KEY')
  return crypto.createHash('sha256').update(jwtSecret).digest() // 仅开发兜底
}

const config = {
  isProd,
  port: Number(env.PORT || 3000),
  trustProxy: String(env.TRUST_PROXY || '1') === '1',
  appId: required('WX_APPID', 'wx_dev_appid'),
  appSecret: required('WX_APP_SECRET', 'dev_app_secret'),
  // 本地联调：允许 code 以 mock_ 开头直接映射 openid；生产必须显式 WX_MOCK=1 才启用
  wxMock: String(env.WX_MOCK || (isProd ? '0' : '1')) === '1',
  jwt: {
    secret: jwtSecret,
    ttl: Number(env.JWT_TTL_SECONDS || 604800)
  },
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'zhixing_banxue',
    connectionLimit: Number(env.DB_POOL || 10),
    charset: 'utf8mb4'
  },
  phone: {
    key: phoneKey(),
    salt: env.PHONE_HASH_SALT || 'dev-phone-salt'
  },
  pay: {
    mock: payMock,
    mchid: env.WXPAY_MCHID || '',
    serialNo: env.WXPAY_SERIAL_NO || '',
    privateKeyPath: path.resolve(__dirname, '..', env.WXPAY_PRIVATE_KEY_PATH || './secrets/apiclient_key.pem'),
    apiV3Key: env.WXPAY_APIV3_KEY || '',
    platformCertPath: path.resolve(__dirname, '..', env.WXPAY_PLATFORM_CERT_PATH || './secrets/wechatpay_platform_cert.pem'),
    notifyUrl: env.WXPAY_NOTIFY_URL || 'http://127.0.0.1:3000/api/pay/notify',
    refundNotifyUrl: env.WXPAY_REFUND_NOTIFY_URL || 'http://127.0.0.1:3000/api/pay/refund-notify'
  },
  sms: {
    provider: env.SMS_PROVIDER || 'mock',
    devCode: env.SMS_DEV_CODE || '123456',
    sign: env.SMS_SIGN || '行知伴学'
  },
  minor: {
    singleLimit: Number(env.MINOR_SINGLE_LIMIT_CENTS || 10000),
    dailyLimit: Number(env.MINOR_DAILY_LIMIT_CENTS || 30000),
    monthlyLimit: Number(env.MINOR_MONTHLY_LIMIT_CENTS || 50000),
    consentVersion: env.MINOR_CONSENT_VERSION || 'v1'
  },
  deletion: {
    coolingDays: Number(env.DELETE_COOLING_DAYS || 7)
  },
  invite: {
    rewardQuota: Number(env.INVITE_REWARD_QUOTA || 10),
    rewardDays: Number(env.INVITE_REWARD_DAYS || 30)
  },
  ai: {
    mock: aiMock,
    maxQuestionChars: Number(env.AI_MAX_QUESTION_CHARS || 2000),
    maxHistoryTurns: Number(env.AI_MAX_HISTORY_TURNS || 10),
    maxHistoryChars: Number(env.AI_MAX_HISTORY_CHARS || 6000),
    firstTokenMs: Number(env.AI_FIRST_TOKEN_MS || 20000),
    idleMs: Number(env.AI_IDLE_MS || 30000),
    totalMs: Number(env.AI_TOTAL_MS || 90000),
    perUserPerMin: Number(env.AI_RATE_PER_USER || 20),
    perIpPerMin: Number(env.AI_RATE_PER_IP || 60)
  },
  dsh: {
    baseUrl: (env.DSH_BASE_URL || '').replace(/\/+$/, ''),
    apiKey: env.DSH_API_KEY || '',
    model: env.DSH_MODEL || 'deepseek-chat',
    path: env.DSH_PATH || '/v1/chat/completions',
    temperature: Number(env.DSH_TEMPERATURE || 0.6),
    // 输出预算。注意：DeepSeek V4.1 Flash 这类推理模型会先输出 reasoning_content
    // 再输出正文，思考也计入 max_tokens。800 在纯文字下勉强够，带图片时经常
    // 「思考用完预算、正文为空」，所以默认提到 3000。
    maxTokens: Number(env.DSH_MAX_TOKENS || 3000),
    /**
     * 思考强度。留空 = 不传该参数，用服务商默认（实测最省：
     * deepseek-flash 默认思考约 600 token 就出正文，反而是
     * reasoning_effort=low 会想掉 2000+ token）。
     *
     * 只在确实需要更强推理时才用 DSH_REASONING_EFFORT=high 覆盖。
     */
    reasoningEffort: String(env.DSH_REASONING_EFFORT || '')
  },
  moderation: {
    // local：本地词表；wechat：msgSecCheck（生产默认）；mock：仅本地
    provider: env.MODERATION_PROVIDER || (isProd ? 'wechat' : 'local'),
    failOpen: String(env.MODERATION_FAIL_OPEN || '0') === '1'
  },
  circuit: {
    // AI 上游连续失败达到阈值后熔断，冷却结束放 1 个探测请求
    aiThreshold: Number(env.AI_CIRCUIT_THRESHOLD || 5),
    aiCooldownMs: Number(env.AI_CIRCUIT_COOLDOWN_MS || 60000)
  },
  alerts: {
    webhookUrl: env.ALERT_WEBHOOK_URL || '',
    minIntervalMs: Number(env.ALERT_MIN_INTERVAL_MS || 5 * 60 * 1000)
  },
  metrics: {
    // 未配置时 /api/metrics 直接 404，避免生产裸奔
    token: env.METRICS_TOKEN || ''
  },
  readinessTimeoutMs: Number(env.READINESS_TIMEOUT_MS || 2000)
}

if (!config.pay.mock) {
  const missing = ['mchid', 'serialNo', 'apiV3Key'].filter((k) => !config.pay[k])
  if (missing.length) throw new Error(`[config] PAY_MOCK=0 时必须配置：${missing.join(', ')}`)
  if (!env.WXPAY_PRIVATE_KEY_PATH || !env.WXPAY_PLATFORM_CERT_PATH) {
    throw new Error('[config] PAY_MOCK=0 时必须配置商户私钥与平台证书路径')
  }
}

if (!config.ai.mock) {
  if (!config.dsh.baseUrl) throw new Error('[config] AI_MOCK=0 时必须配置 DSH_BASE_URL')
  if (!config.dsh.apiKey) throw new Error('[config] AI_MOCK=0 时必须配置 DSH_API_KEY')
  if (config.moderation.provider !== 'wechat') {
    throw new Error('[config] 生产环境内容安全必须使用 MODERATION_PROVIDER=wechat（本地词表仅兜底）')
  }
}

module.exports = config
