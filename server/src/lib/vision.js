/**
 * 视觉能力判定。
 *
 * 为什么要单独判断：用户可能配的是 deepseek-chat（纯文本），把图片塞给它
 * 只会得到「我看不到图片」——那就成了之前要避免的假答案。
 * 所以先判断当前端点能不能看图，不能就明确告知，而不是硬发。
 *
 * 判定依据：模型名里的关键字。误判时可以在配置页把模型名改成带 vision 的字样，
 * 或直接用下面的 KNOWN_VISION 列表里已有的模型。
 */
const VISION_HINTS = [
  // DeepSeek V4.1 Flash（2026-09-10 发布）原生多模态，API 模型名为 deepseek-flash。
  // 旧名 deepseek-v4-flash / deepseek-v4-flash-vision-exp 会被官方路由到它。
  'deepseek-flash',
  'deepseek-v4-flash',
  'vl', // qwen-vl / glm-4v 系列常写作 vl
  'glm-4v', // glm 的视觉版用 4v 不是 vl，单独列出
  'glm-4.5v',
  'vision',
  'gpt-4o',
  'gpt-4.1',
  'gpt-5',
  'claude-3',
  'claude-4',
  'gemini',
  'llava',
  'internvl',
  'minicpm-v',
  'pixtral',
  'step-1v',
  'doubao-vision'
]

/** 已知确定不支持看图的模型（显式排除，避免上面的关键字误命中） */
const KNOWN_TEXT_ONLY = [
  'deepseek-chat',
  'deepseek-coder',
  'deepseek-reasoner',
  'deepseek-v3',
  'gpt-3.5-turbo'
]

function isVisionModel(model) {
  const name = String(model || '').toLowerCase().trim()
  if (!name) return false
  if (KNOWN_TEXT_ONLY.some((m) => name === m || name.startsWith(m + '-'))) return false
  return VISION_HINTS.some((hint) => name.includes(hint))
}

module.exports = { isVisionModel, VISION_HINTS, KNOWN_TEXT_ONLY }
