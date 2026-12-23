/**
 * 注入平台全局 AI Key（写进 ai_endpoint_config 表）。
 *
 * 为什么用脚本而不是直接 UPDATE：
 * - Key 必须先 AES-256-GCM 加密再落库，手工拼 SQL 会存成明文；
 * - 需要同时写入掩码 hint、base_url、model、enabled，缺一项就跑不起来。
 *
 * 用法（三选一）：
 *   node scripts/seed-ai-key.js --key sk-xxx
 *   $env:DSH_API_KEY="sk-xxx"; node scripts/seed-ai-key.js
 *   node scripts/seed-ai-key.js --key sk-xxx --base-url https://api.deepseek.com --model deepseek-flash
 *
 * 可选参数：
 *   --base-url   默认 https://api.deepseek.com
 *   --model      默认 deepseek-flash（官方 V4.1 Flash，原生多模态，支持看图）
 *                纯文本模型可写 deepseek-chat，但届时拍照提问会被拒绝
 *   --path       默认 /v1/chat/completions
 *   --disable    只写入不启用（之后再在页面上开启）
 *   --show       只查看当前配置，不写入
 *
 * 安全：脚本不会把 Key 回显到终端，也不会写进日志；只打印掩码。
 */
const aiConfig = require('../src/services/ai-config')
const db = require('../src/db')

function arg(name, fallback = '') {
  const idx = process.argv.indexOf(`--${name}`)
  if (idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('--')) {
    return process.argv[idx + 1]
  }
  return fallback
}

function hasFlag(name) {
  return process.argv.includes(`--${name}`)
}

async function show() {
  const runtime = await aiConfig.resolve()
  const view = aiConfig.publicView(runtime)
  console.log('当前平台 AI 配置：')
  console.log(`  已配置: ${view.configured}`)
  console.log(`  已启用: ${view.enabled}`)
  console.log(`  地址:   ${view.baseUrl || '（空）'}`)
  console.log(`  模型:   ${view.model || '（空）'}`)
  console.log(`  Key:    ${view.hint || '（未设置）'}`)
  console.log(`  来源:   ${view.source}`)
  if (view.lastError) console.log(`  最近错误: ${view.lastError}`)
}

async function main() {
  if (hasFlag('show')) {
    await show()
    return
  }

  // Key 优先取命令行参数，其次环境变量；都不给就明确报错，绝不写入空 Key
  const key = arg('key', process.env.DSH_API_KEY || '').trim()
  if (!key) {
    console.error('缺少 Key。用法：')
    console.error('  node scripts/seed-ai-key.js --key sk-xxxxxxxx')
    console.error('  或先设置环境变量 DSH_API_KEY 再运行')
    console.error('查看当前配置：node scripts/seed-ai-key.js --show')
    process.exitCode = 1
    return
  }
  if (key.length < 8) {
    console.error('Key 太短，疑似粘贴不完整')
    process.exitCode = 1
    return
  }

  const baseUrl = arg('base-url', 'https://api.deepseek.com')
  const model = arg('model', 'deepseek-flash')
  const path = arg('path', '/v1/chat/completions')
  const enabled = !hasFlag('disable')

  const saved = await aiConfig.save({ baseUrl, model, path, apiKey: key, enabled })
  console.log('已写入平台 AI 配置：')
  console.log(`  地址:   ${baseUrl}`)
  console.log(`  模型:   ${model}`)
  console.log(`  Key:    ${saved.hint}   （明文只在本次调用中出现，未落日志）`)
  console.log(`  已启用: ${saved.enabled}`)
  console.log('')
  console.log('提示：AI_MOCK 需为 false（miniprogram/config.js）才会走真实模型。')
}

main()
  .then(() => db.close())
  .catch(async (err) => {
    console.error('失败:', err.code || err.message)
    await db.close().catch(() => {})
    process.exitCode = 1
  })
