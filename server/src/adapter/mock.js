/**
 * 本地流式适配器：开发/演示/上游不可用时的非 AI 兜底。
 * 只产出引导式文本，不接任何外部服务，也不冒充真实模型。
 */
const config = require('../config')

const PHASES = {
  qa: '正在梳理解题思路',
  mistake: '正在分析错因',
  card: '正在核对卡片资料',
  card_deep: '正在结合资料展开解读',
  book: '正在查看书目与摘录',
  book_thread: '正在按目录梳理脉络',
  report: '正在整理统计口径',
  image: '正在准备文字提示'
}

const TEXTS = {
  qa: [
    '我先复述一下：这道题在问已知条件之间的数量关系，考查的是函数最值。\n\n',
    '1. 先把题目里的条件翻译成式子，明确自变量和取值范围。\n',
    '2. 再看式子的结构：是顶点式、交点式，还是需要配方？\n',
    '3. 比较区间端点和顶点，判断最值可能出现在哪里。\n\n',
    '你来试：先把解析式写出来，再告诉我你卡在哪一步。'
  ],
  mistake: [
    '错因：更像是审题时漏掉了取值范围，不是计算错误。\n',
    '关键一步：先确认自变量允许的区间，再讨论顶点是否落在区间内。\n',
    '知识溯源：数学 · 二次函数最值；数学 · 函数定义域。\n',
    '前置知识：配方法、区间端点的含义。\n\n',
    '你可以先只做一件事：把区间标在草稿纸上，再判断顶点位置。'
  ],
  card: [
    '据卡片资料：这张卡讲的是事件发生的时间、地点与主要经过。\n',
    '可以怎么理解：先分清背景、过程、结果三层，再回看资料中的原始表述。\n',
    '还可以查：同一天的报纸原文、权威党史读本中的对应章节（具体页码请自行核对）。\n\n',
    '资料未提及的问题，我不会补充。你想先看哪一层？'
  ],
  card_deep: [
    '据卡片资料：这件事发生在民族危亡与思想交锋并存的年代，先要看清当时要解决的紧迫问题。\n',
    '关键细节一：资料强调了参与者对「为什么出发」的讨论，这解释了后来路线选择的原因。\n',
    '关键细节二：资料提到组织方式的变化，它说明这件事不只是偶然事件，而是有准备的行动。\n\n',
    '为什么值得记住：把「目标—条件—代价」三层分开看，比记住结论更有用。\n',
    '还可以查什么：同一时期的会议记录、当时报刊的报道原文（具体出处请自行核对）。\n\n',
    '以上只依据卡片资料展开；资料未提及的细节我不会补写。'
  ],
  book: [
    '据书目资料：这本书围绕一个主题展开，目录显示它按时间与问题两条线组织。\n\n',
    '阅读观察点：\n1. 作者先交代了什么背景？\n2. 哪些段落是原始文献，哪些是后人的解读？\n',
    '3. 摘录之间有没有互相印证的地方？\n\n',
    '可以带着这个问题读：如果把书中的结论换成你的话，你会怎么说？'
  ],
  book_thread: [
    '《这本书》脉络（依据目录与摘录）\n\n',
    '1. 起点：目录第一部分交代背景与问题，先弄清要解决什么。\n',
    '2. 展开：中间几部分按时间推进，摘录提示关注组织方式与选择。\n',
    '3. 收束：最后一部分回到方法层面，可结合摘录核对结论。\n\n',
    '读法建议：先确定每一部分要回答的问题，再回来看摘录是否支持你的理解。\n\n',
    '> 仅依据目录与摘录梳理，AI 辅助生成。'
  ],
  report: [
    '规则统计显示：当前错题集中在二次函数与受力分析，平均掌握度偏低。\n',
    '观察 1：错因以审题遗漏为主，不是不会算。\n',
    '观察 2：近 7 天新增错题少于到期复习量，复习优先于刷新题。\n\n',
    '今天可以做：挑 2 道到期题，只写第一步思路，不写完整解答。'
  ],
  image: [
    '我这边只能阅读文字，看不到图片内容，也不能根据图片猜题目。\n\n',
    '请把题干、已知条件和要求输入进来，我会按步骤陪你分析。'
  ]
}

function chunkText(text, size = 6) {
  const chars = Array.from(text)
  const chunks = []
  for (let i = 0; i < chars.length; i += size) chunks.push(chars.slice(i, i + size).join(''))
  return chunks
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    const timer = setTimeout(resolve, ms)
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer)
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
        },
        { once: true }
      )
    }
  })
}

async function* streamMock({ scenario, signal }) {
  const text = (TEXTS[scenario] || TEXTS.qa).join('')
  const chunks = chunkText(text)
  for (const chunk of chunks) {
    if (signal && signal.aborted) return
    await sleep(Number(config.ai.mockFrameMs || 18), signal)
    yield chunk
  }
}

module.exports = { streamMock, PHASES, TEXTS }
