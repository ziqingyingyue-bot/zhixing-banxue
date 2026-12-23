/**
 * 本地模拟 AI：引导式回答，不直接给最终答案。
 *
 * 只在 config.AI_MOCK = true（纯离线演示）时使用。
 * 注意：这里的文案是写死的模板，不是模型输出。为防止被误当成真实回答，
 * 每段回复都带「演示模板」水印，且 meta 帧标注 model='local-template-mock'。
 */

/** 统一的演示水印，客户端可据此展示「演示内容」标识 */
const MOCK_WATERMARK = '（本段为本地演示模板，非 AI 模型生成）'

const ANSWERS = {
  quadratic: `【先看题目】
这是二次函数求最值。先不急着算，我想确认：题目给的是「一般式 y=ax²+bx+c」，还是「顶点式 y=a(x-h)²+k」？

【思路拆成三步】
第一步 定位开口方向：看 a 的正负，决定有最大值还是最小值。
第二步 找对称轴：一般式用 x = -b/(2a)，顶点式直接读 h。
第三步 代入求值：把对称轴代回原式，得到最值；再检查定义域是否被限制。

【你来试一步】
先写出 a、b 的值，判断开口方向。写出来我再帮你看下一步。`,
  tense: `【先分清场景】
时态混乱通常不是记不住，是没先判断「这件事发生在什么时候、和现在什么关系」。

【三个问题】
1. 动作发生在过去、现在，还是将来？
2. 它和现在有没有联系？（现在完成时 vs 一般过去时）
3. 有没有明确的时间状语？（yesterday / since 2020 / already）

【你来试】
把你要写的那句话发我，标出时间状语，我陪你判断该用哪个时态。`,
  physics: `【先画图】
受力分析题第一步永远是隔离物体：把研究对象单独拿出来，画出所有外力。

【按顺序找力】
1. 重力：竖直向下，一定有。
2. 接触力：支持力、摩擦力，看接触面有没有挤压和相对运动趋势。
3. 其他：拉力、浮力、电场力等按题设补。

【你来试】
告诉我是哪个物体、放在什么面上，先画重力和支持力，再判断有没有摩擦力。`,
  general: `【我想先了解两件事】
1. 你已经想到哪一步了？
2. 卡住的是概念、公式，还是计算？

【一般思路】
先把题目里的已知条件一条条列出来，再找它们和问题之间的关系；如果缺少条件，回头确认题目有没有漏读。

【你来试】
把题目文字发我（粘贴即可），并写出你的第一步，我接着往下拆。`
}

function buildAnswer(question) {
  const q = String(question || '')
  if (/二次函数|抛物线|顶点|最值/.test(q)) return ANSWERS.quadratic
  if (/时态|语法|英语|过去时|完成时/.test(q)) return ANSWERS.tense
  if (/受力|摩擦力|加速度|物理|牛顿/.test(q)) return ANSWERS.physics
  return ANSWERS.general
}

function splitChunks(text, size) {
  const chars = Array.from(text)
  const out = []
  for (let i = 0; i < chars.length; i += size) {
    out.push(chars.slice(i, i + size).join(''))
  }
  return out
}

function stream(options) {
  const { question, onFrame, onDone, onError } = options
  // 水印放在正文末尾，确保无论哪段模板都能被识别为演示内容
  const answer = buildAnswer(question) + '\n\n' + MOCK_WATERMARK
  const chunks = splitChunks(answer, 6)

  // model 字段明确标注本地模板，避免下游把它当成真实模型名
  const frames = [{ t: 'meta', session_id: 'mock-' + Date.now().toString(36), model: 'local-template-mock', mock: true }]
  const plan = [
    { at: 0, text: '先看题目' },
    { at: 0.42, text: '拆解步骤' },
    { at: 0.84, text: '留一步给你' }
  ]

  let planIndex = 0
  chunks.forEach((chunk, i) => {
    while (
      planIndex < plan.length &&
      i >= Math.floor(chunks.length * plan[planIndex].at)
    ) {
      frames.push({ t: 'phase', text: plan[planIndex].text })
      planIndex += 1
    }
    frames.push({ t: 'delta', text: chunk })
  })
  frames.push({ t: 'done', usage: { tokens: answer.length } })

  let index = 0
  let timer = null
  let finished = false

  function finish(payload) {
    if (finished) return
    finished = true
    if (onDone) onDone(payload || {})
  }

  function tick() {
    if (finished) return
    if (index >= frames.length) {
      finish({})
      return
    }
    const frame = frames[index]
    index += 1
    if (onFrame) onFrame(frame)
    timer = setTimeout(tick, frame.t === 'delta' ? 26 : 220)
  }

  timer = setTimeout(tick, 280)

  return {
    abort() {
      if (finished) return
      clearTimeout(timer)
      finish({ aborted: true })
    }
  }
}

module.exports = { stream, buildAnswer, MOCK_WATERMARK }
