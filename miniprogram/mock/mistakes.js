/**
 * 错题 mock 数据与解析模板。
 *
 * 设计边界（与产品要求一致）：
 * - 只接收文字题目，没有图片或题目识别相关字段；
 * - 解析是「引导型」的分步讲解，不是把最终答案塞给用户；
 * - 真实环境由服务端调用 AI，本文件只用于本地演示与断网兜底。
 *
 * TODO: 接入真实 BFF 后，本文件只保留 fallbackAnalysis()，种子数据迁到服务端；
 *       mock/seed 数据不含真实学生的任何信息。
 */
const { DAY } = require('../utils/format')

const SEED_DAYS = [
  { id: 'm_math_quad', subject: 'math', subjectLabel: '数学', days: 1, mastery: 0.45, reps: 1, interval: 1, dueOffset: -1 },
  { id: 'm_phys_newton', subject: 'physics', subjectLabel: '物理', days: 2, mastery: 0.3, reps: 0, interval: 1, dueOffset: 0 },
  { id: 'm_eng_perfect', subject: 'english', subjectLabel: '英语', days: 3, mastery: 0.6, reps: 2, interval: 3, dueOffset: 2 },
  { id: 'm_chem_redox', subject: 'chemistry', subjectLabel: '化学', days: 5, mastery: 0.2, reps: 0, interval: 1, dueOffset: 0 },
  { id: 'm_math_prob', subject: 'math', subjectLabel: '数学', days: 8, mastery: 0.85, reps: 3, interval: 7, dueOffset: 5 }
]

const STEMS = {
  m_math_quad: {
    stem: '已知函数 f(x)=x²-4x+3，求它在区间 [0,3] 上的最大值和最小值。',
    userAnswer: '最小值 -1，最大值 3。',
    errorType: '审题偏差',
    errorNote: '代入顶点后只看了 x=0，没比较右端点 x=3。',
    source: 'manual',
    hint: '先看对称轴是否在区间内，再把顶点与两个端点放在一起比较。',
    hintSteps: ['对称轴 x=2 在 [0,3] 内', 'f(2)=-1，f(0)=3，f(3)=0', '最小值 -1，最大值 3'],
    knowledge: ['二次函数的图象与性质', '闭区间上的最值'],
    prerequisites: [
      { name: '配方法', why: '把一般式化成顶点式，能直接看出对称轴和顶点。' },
      { name: '对称轴公式 x=-b/2a', why: '判断对称轴是否落在给定区间内。' }
    ]
  },
  m_phys_newton: {
    stem: '质量 2kg 的物体放在水平面上，受到 6N 的水平拉力，摩擦力为 2N，求物体的加速度。',
    userAnswer: 'a=F/m=6/2=3 m/s²。',
    errorType: '概念不清',
    errorNote: '把拉力直接当成合力，没有减去摩擦力。',
    source: 'paste',
    hint: '牛顿第二定律里的 F 是合力，先做水平方向受力分析。',
    hintSteps: ['合力 F合=6-2=4N', 'a=F合/m=4/2=2 m/s²', '方向与合力相同'],
    knowledge: ['牛顿第二定律', '受力分析'],
    prerequisites: [
      { name: '合力与分力', why: '多个力同时作用时要先合成。' },
      { name: '滑动摩擦力', why: '先判断摩擦力大小与方向。' }
    ]
  },
  m_eng_perfect: {
    stem: '用括号内动词的适当形式填空：I ___ (live) here since 2018.',
    userAnswer: 'lived',
    errorType: '概念不清',
    errorNote: '看到过去时间就填了过去式，忽略了 since 的用法。',
    source: 'manual',
    hint: 'since + 时间点，是从过去持续到现在的标志，用现在完成时。',
    hintSteps: ['since + 时间点 → 现在完成时', '主语 I 用 have，live 的过去分词是 lived', '答案：have lived'],
    knowledge: ['现在完成时', 'since 与 for 的区别'],
    prerequisites: [
      { name: '动词过去分词', why: '完成时由 have/has + 过去分词构成。' },
      { name: '一般过去时', why: '区分「过去发生」与「持续到现在」。' }
    ]
  },
  m_chem_redox: {
    stem: '反应 2Na + Cl₂ → 2NaCl 中，氧化剂是哪种物质？',
    userAnswer: 'Na。',
    errorType: '概念不清',
    errorNote: '记混了氧化剂与还原剂。',
    source: 'manual',
    hint: '标出化合价，看谁得电子、化合价降低。',
    hintSteps: ['Na：0 → +1，失电子', 'Cl：0 → -1，得电子', '得电子的是氧化剂，所以是 Cl₂'],
    knowledge: ['氧化还原反应', '化合价与电子转移'],
    prerequisites: [
      { name: '元素化合价', why: '先标出各元素化合价才能判断升降。' },
      { name: '电子得失', why: '氧化还原的本质是电子转移。' }
    ]
  },
  m_math_prob: {
    stem: '袋中有 3 个红球和 2 个白球，任取 2 个球，求恰好取到 1 个红球的概率。',
    userAnswer: '3/5 × 2/5 = 6/25。',
    errorType: '方法没想到',
    errorNote: '把「任取 2 个」当成有放回地分两步取。',
    source: 'manual',
    hint: '任取 2 个是无序组合，先数组合总数，再数目标事件。',
    hintSteps: ['样本空间 C(5,2)=10', '恰有 1 红：C(3,1)×C(2,1)=6', 'P=6/10=3/5'],
    knowledge: ['古典概型', '组合数'],
    prerequisites: [
      { name: '组合数公式', why: '无序选取要用组合而不是排列。' },
      { name: '等可能样本空间', why: '保证每个基本事件概率相同。' }
    ]
  }
}

const ANALYSIS = {
  m_math_quad: {
    summary: '错在只比较了顶点和一个端点。闭区间求最值，要把顶点与两个端点的函数值放在一起比。',
    steps: [
      { title: '先看开口与对称轴', text: 'f(x)=x²-4x+3 开口向上，对称轴 x=-b/(2a)=2。区间 [0,3] 包含对称轴，最小值一定在顶点取得。' },
      { title: '算顶点与端点', text: 'f(2)=4-8+3=-1；f(0)=3；f(3)=9-12+3=0。最大值要在两个端点之间比较。' },
      { title: '下结论', text: '最小值 -1（x=2）；最大值 3（x=0）。你的最小值是对的，错在漏掉了 x=3 的端点值。' }
    ],
    keyIdea: '闭区间上的二次函数最值 = 顶点值（若在区间内）与两个端点值三者比较。',
    knowledge: ['二次函数的图象与性质', '闭区间上的最值'],
    prerequisites: [
      { name: '配方法', why: '把一般式化成顶点式，能直接看出对称轴和顶点。' },
      { name: '对称轴公式 x=-b/2a', why: '判断对称轴是否落在给定区间内。' }
    ]
  },
  m_phys_newton: {
    summary: '把拉力直接当成了合力。牛顿第二定律里的 F 是物体受到的合力，要先做受力分析。',
    steps: [
      { title: '受力分析', text: '水平方向：拉力 6N 向前，摩擦力 2N 向后；竖直方向重力与支持力平衡。合力 F合=6-2=4N。' },
      { title: '代入定律', text: 'a=F合/m=4/2=2 m/s²，方向与合力相同。' },
      { title: '回顾易错点', text: '题目出现多个水平力时，先合成再除以质量，不能只挑一个力代入。' }
    ],
    keyIdea: '先求合力，再用 a=F合/m；不要拿单个力当合力。',
    knowledge: ['牛顿第二定律', '受力分析'],
    prerequisites: [
      { name: '合力与分力', why: '多个力同时作用时要先合成。' },
      { name: '滑动摩擦力', why: '先判断摩擦力大小与方向。' }
    ]
  },
  m_eng_perfect: {
    summary: 'since 2018 表示从过去持续到现在，要用现在完成时 have/has + 过去分词，一般过去时不表示「持续」。',
    steps: [
      { title: '找时间标志', text: 'since + 时间点、for + 时间段，都是现在完成时的典型标志。' },
      { title: '确定结构', text: '主语 I 用 have；live 的过去分词是 lived，所以填 have lived。' },
      { title: '对比一般过去时', text: 'lived 只说明过去发生过，不能表达持续到现在，与 since 冲突。' }
    ],
    keyIdea: 'since + 时间点 → 现在完成时：have/has + 过去分词。',
    knowledge: ['现在完成时', 'since 与 for 的区别'],
    prerequisites: [
      { name: '动词过去分词', why: '完成时由 have/has + 过去分词构成。' },
      { name: '一般过去时', why: '区分「过去发生」与「持续到现在」。' }
    ]
  },
  m_chem_redox: {
    summary: '记混了氧化剂与还原剂。氧化剂是得电子、化合价降低的物质，这题里是 Cl₂。',
    steps: [
      { title: '标化合价', text: 'Na 从 0 升到 +1，Cl 从 0 降到 -1。' },
      { title: '判断升降', text: 'Na 失电子被氧化，是还原剂；Cl₂ 得电子被还原，是氧化剂。' },
      { title: '记口诀', text: '「升失氧还原剂，降得还氧化剂」——升价、失电子、被氧化的是还原剂。' }
    ],
    keyIdea: '化合价降低、得电子的物质是氧化剂。',
    knowledge: ['氧化还原反应', '化合价与电子转移'],
    prerequisites: [
      { name: '元素化合价', why: '先标出各元素化合价才能判断升降。' },
      { name: '电子得失', why: '氧化还原的本质是电子转移。' }
    ]
  },
  m_math_prob: {
    summary: '「任取 2 个」是无序组合，样本空间要数组合数，不能按有放回的两步乘法直接算概率。',
    steps: [
      { title: '数样本空间', text: '5 个球任取 2 个，组合数 C(5,2)=10，每种组合等可能。' },
      { title: '数目标事件', text: '恰有 1 红：从 3 红中取 1 个、2 白中取 1 个，C(3,1)×C(2,1)=6。' },
      { title: '算概率', text: 'P=6/10=3/5。你算出的 6/25 是把两次取球当成独立事件相乘，漏掉了顺序。' }
    ],
    keyIdea: '古典概型 = 目标事件数 ÷ 样本空间总数，先数组合再相除。',
    knowledge: ['古典概型', '组合数'],
    prerequisites: [
      { name: '组合数公式', why: '无序选取要用组合而不是排列。' },
      { name: '等可能样本空间', why: '保证每个基本事件概率相同。' }
    ]
  }
}

const FALLBACK = {
  审题偏差: {
    summary: '先别急着算：把已知条件、所求目标、限制条件逐条写下来，再对照检查是否漏看。',
    steps: [
      { title: '逐条抄条件', text: '把题目中的数字、范围、单位抄到草稿纸上，标出「所求」。' },
      { title: '回看限制', text: '看有没有范围、方向、单位、时间等容易漏掉的限制。' },
      { title: '重算一遍', text: '换一种顺序重做一次，对比两次结果是否一致。' }
    ],
    keyIdea: '审题偏差靠「写下来 + 回头看」解决，不靠算得快。'
  },
  概念不清: {
    summary: '先回到定义本身：这个概念的条件、结论、适用边界分别是什么？',
    steps: [
      { title: '说出定义', text: '用自己的话复述定义，卡住的地方就是没懂的地方。' },
      { title: '找一个反例', text: '举一个不符合条件、结论就不成立的例子，理解边界。' },
      { title: '再做原题', text: '带着定义重做一遍，把每一步依据写出来。' }
    ],
    keyIdea: '概念题错，先补定义和适用条件，再刷同类题。'
  },
  计算失误: {
    summary: '计算失误通常不是「不会」，而是跳步和检验缺失。把过程拆细，留出验算时间。',
    steps: [
      { title: '分步写', text: '每一步只做一件事，写清等号两边在变什么。' },
      { title: '估算验算', text: '先估一个大概范围，再和结果对比；单位也要检查。' },
      { title: '换成检验', text: '把结果代回原式或换一种方法再算一次。' }
    ],
    keyIdea: '不要跳步；算完留 30 秒验算。'
  },
  方法没想到: {
    summary: '换一个切入点：先看题目属于哪一类，再找已知与所求之间的桥。',
    steps: [
      { title: '归类', text: '这题考的是哪个知识点？常见的两种解法是什么？' },
      { title: '找桥', text: '已知量和所求量之间缺什么中间量？先把它求出来。' },
      { title: '做特例', text: '先取一个简单数或极端情况试算，找到思路再一般化。' }
    ],
    keyIdea: '先归类找桥，再动笔演算，比直接硬算省时间。'
  },
  其他: {
    summary: '先自己重做一遍，再用三步自检定位卡点，别急着看讲解。',
    steps: [
      { title: '重做', text: '遮住答案，限制 5 分钟独立重做。' },
      { title: '标卡点', text: '在哪一步停下来的？写一句话描述。' },
      { title: '对照', text: '带着卡点去看解析，只看卡住的那一步。' }
    ],
    keyIdea: '先做后看，只补卡住的那一步。'
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

/** 生成 5 条演示错题（时间相对今天计算） */
function seedMistakes() {
  const now = Date.now()
  return SEED_DAYS.map(function (seed) {
    const base = STEMS[seed.id]
    return {
      id: seed.id,
      subject: seed.subject,
      subjectLabel: seed.subjectLabel,
      stem: base.stem,
      userAnswer: base.userAnswer,
      errorType: base.errorType,
      errorNote: base.errorNote,
      source: base.source,
      mastery: seed.mastery,
      status: 'done',
      analysis: analysisFor({ id: seed.id, errorType: base.errorType }),
      createdAt: now - seed.days * DAY,
      reps: seed.reps,
      interval: seed.interval,
      nextReviewAt: now + seed.dueOffset * DAY,
      lastReviewAt: null
    }
  })
}

/** 根据错题内容选择解析模板 */
function analysisFor(mistake) {
  if (!mistake) return clone(FALLBACK['其他'])
  return clone(ANALYSIS[mistake.id] || FALLBACK[mistake.errorType] || FALLBACK['其他'])
}

/** AI 不可用时的非 AI 兜底：仍给出可执行的自检步骤，并明确标注来源 */
function fallbackAnalysis(errorType) {
  const base = clone(FALLBACK[errorType] || FALLBACK['其他'])
  base.summary = 'AI 解析暂时不可用。先按下面的三步自检，稍后再重试；这部分内容不含 AI 生成。'
  base.degraded = true
  return base
}

module.exports = {
  seedMistakes,
  analysisFor,
  fallbackAnalysis
}
