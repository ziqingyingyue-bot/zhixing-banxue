/**
 * 红色日记的本地 AI 模拟。
 * 只在 config.MOCK=true 时使用；真实环境由服务端按 card_id 取卡片正文后生成，
 * 客户端不把卡片正文当作「资料」上传。
 */

const PHASE = '正在对照卡片资料'

function streamText(text, handlers) {
  const { onFrame, onDone } = handlers || {}
  let index = 0
  let aborted = false
  let timer = null

  const step = () => {
    if (aborted) return
    if (index >= text.length) {
      if (onDone) onDone({ t: 'done', usage: { input: 0, output: 0, total: 0 } })
      return
    }
    const chunk = text.slice(index, index + 6)
    index += 6
    if (onFrame) onFrame({ t: 'delta', text: chunk })
    timer = setTimeout(step, 22)
  }

  if (onFrame) onFrame({ t: 'phase', text: PHASE })
  timer = setTimeout(step, 260)

  return {
    abort() {
      aborted = true
      if (timer) clearTimeout(timer)
    }
  }
}

function isOutOfScope(question) {
  return /(全文|原文|第几页|下载|语音|朗读|作者生平|评价他|八卦|爆料)/.test(question)
}

function answerCard(card, question, handlers) {
  const q = String(question || '').trim()
  if (!q) {
    return streamText('先写下你想问的问题，我会只依据这张卡片的资料回答。', handlers)
  }

  let text
  if (isOutOfScope(q)) {
    text = '资料未提及。\n\n这张卡片只提供概述性内容，不包含原文全文、页码或人物生平细节，可以回到卡片下方来源，按书名或机构自行核对。'
  } else {
    const points = (card.guidePoints || []).slice(0, 2)
    text =
      '据卡片资料：【资料1】' +
      card.summary +
      '\n\n可以怎么理解：' +
      points.join('；') +
      '。\n\n还可以查什么：可以查看卡片下方的来源说明，或到「主题合集」里找同一主题的其他卡片对照阅读。\n\n> 内容基于给定资料，AI 辅助生成，仅供学习参考。'
  }

  return streamText(text, handlers)
}

function deepInterpret(card, handlers) {
  const points = card.deepPoints || []
  const text =
    '深度解读\n\n' +
    points.map((item, index) => index + 1 + '. ' + item).join('\n') +
    '\n\n> 内容基于给定资料，AI 辅助生成，仅供学习参考。'
  return streamText(text, handlers)
}

function reportCopy(stats) {
  const cards = stats.cards || 0
  const notes = stats.notes || 0
  const days = stats.streak || 0
  const lines = []
  lines.push('这段时间你读了 ' + cards + ' 张红色知识卡，写下 ' + notes + ' 条心得，连续打卡 ' + days + ' 天。')
  if (notes === 0) {
    lines.push('阅读已经有了开始，下一步可以挑一张最有感触的卡片，写 50 字心得。')
  } else if (cards < 7) {
    lines.push('已经形成记录习惯，可以尝试一周读完一个主题合集。')
  } else {
    lines.push('阅读量已经稳定，建议把同一主题的卡片串起来复述一遍，检验自己是否真的理解。')
  }
  lines.push('> 以上数字来自本地学习记录，AI 仅辅助措辞。')
  return lines.join('\n\n')
}

module.exports = { answerCard, deepInterpret, reportCopy, STARTER_QUESTIONS: [
  '这张卡片最关键的背景是什么？',
  '卡片里的关键词怎么理解？',
  '我还需要补充哪些资料？'
] }
