/**
 * 红色书库的本地 AI 模拟（仅 config.MOCK=true）。
 * 真实环境由服务端按 book_id 取元数据、目录与摘录拼上下文；客户端不上传正文。
 */

const PHASE = '正在对照书目与摘录'

const OUT_OF_SCOPE = /(全文|原文|第几页|下载|电子版|语音|朗读|结局|作者生平|哪里买|完整版)/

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

function answerBook(book, question, handlers) {
  const q = String(question || '').trim()
  if (!q) {
    return streamText('先写下你想了解的问题，我会只依据这本书的元数据、目录与摘录回答。', handlers)
  }

  let text
  if (OUT_OF_SCOPE.test(q)) {
    text =
      '资料未提及。红色书库只提供元数据、目录与经审核的短摘录，不提供全文、电子版、页码或朗读。你可以在下方来源卡里核对版本与章节。'
  } else {
    const toc = (book.toc || []).slice(0, 2).map((item) => item.title)
    const excerpt = (book.excerpts || [])[0]
    text =
      '依据书目资料：\n《' +
      book.title +
      '》' +
      (book.author ? '，' + book.author : '') +
      '，' +
      book.publisher +
      ' ' +
      book.year +
      ' 年版。' +
      book.intro +
      '\n\n目录显示：' +
      toc.join('；') +
      '。\n\n摘录里的一个细节：' +
      (excerpt ? excerpt.content : '暂无摘录') +
      '\n\n可以带着这个问题读：把这一章的问题换成你自己的话，再找一条摘录对照。' +
      '\n\n> 仅依据元数据、目录与摘录，AI 辅助生成，仅供学习参考。'
  }

  return streamText(text, handlers)
}

/** 脉络梳理（会员）：只依据目录与摘录，输出 3~5 个节点 */
function threadBook(book, handlers) {
  const toc = (book.toc || []).slice(0, 4)
  const lines = toc.map((item, index) => {
    const ex = (book.excerpts || [])[index]
    return index + 1 + '. ' + item.title.replace(/^第[一二三四五六七八九十]+[章部分]+/, '') +
      '：' + (ex ? '摘录提示这一部分关注「' + ex.content.slice(0, 24) + '…」' : '可结合目录问题阅读。')
  })
  const text =
    '《' +
    book.title +
    '》脉络（依据目录与摘录）\n\n' +
    lines.join('\n') +
    '\n\n读法建议：先确定每一部分要回答的问题，再回来看摘录是否支持你的理解。' +
    '\n\n> 仅依据目录与摘录梳理，AI 辅助生成。'
  return streamText(text, handlers)
}

function reportCopy(stats) {
  const books = stats.books || 0
  const done = stats.done || 0
  const notes = stats.notes || 0
  const lines = ['你在书库加入了 ' + books + ' 本书，读完 ' + done + ' 本，写下 ' + notes + ' 条笔记。']
  if (notes === 0) lines.push('下一步可以先挑一条摘录，用自己的话写 50 字笔记。')
  else if (done === 0) lines.push('笔记已经有了，试着把一本在读的书标成读完，形成闭环。')
  else lines.push('已经有读完的书，可以按主题书单再串一条阅读路径。')
  lines.push('> 以上数字来自本地书架记录，AI 仅辅助措辞。')
  return lines.join('\n\n')
}

const STARTER_QUESTIONS = [
  '这本书主要回答什么问题？',
  '目录是怎么组织的？',
  '先读哪一章比较合适？'
]

module.exports = { answerBook, threadBook, reportCopy, STARTER_QUESTIONS }
