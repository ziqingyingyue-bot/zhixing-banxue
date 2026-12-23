/**
 * 图片附件与视觉能力判定。
 *
 * 这条链路的失败模式很隐蔽：如果判断错了「模型能不能看图」，
 * 图片就会被丢给纯文本模型，换回一句「我看不到图片」——用户以为是 AI 笨，
 * 实际是我们发错了请求。所以视觉判定和上传校验都要有测试兜住。
 */
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const os = require('os')

const { isVisionModel } = require('../src/lib/vision')

// 上传目录隔离到临时目录，避免污染仓库
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'zx-img-test-'))
process.env.ZX_UPLOAD_DIR = TMP

const images = require('../src/services/images')

// 1x1 PNG（最小合法图片）
const PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

test('deepseek-flash 判定为视觉模型', () => {
  assert.equal(isVisionModel('deepseek-flash'), true)
})

test('deepseek-chat 判定为纯文本（不能看图）', () => {
  assert.equal(isVisionModel('deepseek-chat'), false)
})

test('其他已知视觉模型可识别', () => {
  for (const m of ['gpt-4o', 'gpt-4o-mini', 'qwen-vl-max', 'glm-4v', 'claude-3-5-sonnet', 'gemini-2.0-flash']) {
    assert.equal(isVisionModel(m), true, `${m} 应判定为视觉模型`)
  }
})

test('未知模型默认按不支持处理（宁可不发，也不发错）', () => {
  for (const m of ['some-random-model', '', null, undefined, 'deepseek-reasoner']) {
    assert.equal(isVisionModel(m), false, `${m} 应判定为不支持`)
  }
})

test('data URL 形式的图片可保存并读回', () => {
  const saved = images.save(`data:image/png;base64,${PNG_B64}`)
  assert.match(saved.id, /^img_[a-f0-9]{16}$/)
  assert.equal(saved.ext, 'png')
  assert.ok(saved.bytes > 0)

  const back = images.readById(saved.id)
  assert.ok(back, '应能按 id 读回')
  assert.equal(back.ext, 'png')
  assert.match(back.dataUrl, /^data:image\/png;base64,/)
})

test('纯 base64（不带 data URL 前缀）也可保存', () => {
  const saved = images.save(PNG_B64)
  assert.ok(images.readById(saved.id))
})

test('非法 id 不会读到文件（防路径穿越）', () => {
  for (const bad of ['../../etc/passwd', 'img_zzzz', '', null, 'img_' + 'a'.repeat(17)]) {
    assert.equal(images.readById(bad), null, `${bad} 应返回 null`)
  }
})

test('非图片内容被拒绝', () => {
  const notImage = Buffer.from('hello world, this is definitely not an image').toString('base64')
  assert.throws(() => images.save(notImage), /只支持 JPEG\/PNG\/WEBP/)
})

test('空内容被拒绝', () => {
  assert.throws(() => images.save(''), /缺少图片内容|图片内容为空/)
})

test('超大图片被拒绝', () => {
  const huge = Buffer.alloc(images.MAX_BYTES + 1024, 0x89)
  huge[0] = 0x89
  huge[1] = 0x50
  huge[2] = 0x4e
  huge[3] = 0x47
  assert.throws(() => images.save(huge.toString('base64')), /不能超过/)
})

test('cleanupExpired 不删除新文件', () => {
  const saved = images.save(PNG_B64)
  const removed = images.cleanupExpired()
  assert.equal(removed, 0, '刚上传的文件不该被清理')
  assert.ok(images.readById(saved.id), '文件应仍存在')
})

test('多模态消息只在有图时构造数组内容', () => {
  const prompts = require('../src/lib/prompts')
  const textOnly = prompts.buildMessages({ scenario: 'qa', question: '你好', history: [] })
  assert.equal(typeof textOnly[textOnly.length - 1].content, 'string')

  const withImage = prompts.buildMessages({
    scenario: 'qa',
    question: '这题怎么做',
    history: [],
    image: { dataUrl: 'data:image/png;base64,AAA' }
  })
  const last = withImage[withImage.length - 1]
  assert.ok(Array.isArray(last.content), '带图时应为多模态数组')
  assert.equal(last.content[0].type, 'text')
  assert.equal(last.content[1].type, 'image_url')
  assert.match(last.content[1].image_url.url, /^data:image\//)
})
