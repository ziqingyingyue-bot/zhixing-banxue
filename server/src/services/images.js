/**
 * 图片附件：保存用户上传的图片，供视觉模型读取。
 *
 * 设计约束：
 * 1. 不落数据库：图片只存在磁盘 uploads/ 下，用随机 id 命名，24 小时后由巡检清理；
 * 2. 只接受 jpeg/png/webp，单张上限 2MB（小程序端已压缩，正常远小于此）；
 * 3. 不接受 GIF/动图，避免多帧带来的审核与体积问题；
 * 4. 文件名不含原始名，防路径穿越；扩展名由嗅探内容决定，不信客户端声明。
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { AppError } = require('../lib/errors')

// 允许测试与部署覆盖存储目录；不设时用仓库内 server/uploads
const UPLOAD_DIR = process.env.ZX_UPLOAD_DIR
  ? path.resolve(process.env.ZX_UPLOAD_DIR)
  : path.join(__dirname, '..', '..', 'uploads')
const MAX_BYTES = 2 * 1024 * 1024
const TTL_MS = 24 * 60 * 60 * 1000

function ensureDir() {
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true })
}

/** 按文件头嗅探真实类型，不信任客户端传的 mime */
function sniff(buffer) {
  if (!buffer || buffer.length < 12) return null
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg'
  // PNG: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'png'
  // WEBP: RIFF....WEBP
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp'
  }
  return null
}

/**
 * 解析 data URL 或纯 base64。
 * @returns {{buffer: Buffer, ext: string}}
 */
function decodeBase64(input) {
  const raw = String(input || '')
  const m = raw.match(/^data:image\/([a-z]+);base64,(.+)$/i)
  const b64 = m ? m[2] : raw.replace(/^data:[^,]*,/, '')
  if (!b64) throw new AppError('INVALID_PARAM', '缺少图片内容', 400)

  let buffer
  try {
    buffer = Buffer.from(b64, 'base64')
  } catch (_) {
    throw new AppError('INVALID_PARAM', '图片内容不是合法的 base64', 400)
  }
  if (!buffer.length) throw new AppError('INVALID_PARAM', '图片内容为空', 400)
  if (buffer.length > MAX_BYTES) {
    throw new AppError('PAYLOAD_TOO_LARGE', `图片不能超过 ${Math.round(MAX_BYTES / 1024 / 1024)}MB`, 413)
  }

  const ext = sniff(buffer)
  if (!ext) throw new AppError('INVALID_PARAM', '只支持 JPEG/PNG/WEBP 图片', 400)
  return { buffer, ext }
}

/**
 * 保存图片，返回 id。
 * id 形如 img_<16字节hex>，只用十六进制字符，天然安全。
 */
function save(input) {
  const { buffer, ext } = decodeBase64(input)
  ensureDir()
  const id = 'img_' + crypto.randomBytes(8).toString('hex')
  const file = path.join(UPLOAD_DIR, `${id}.${ext}`)
  fs.writeFileSync(file, buffer)
  return {
    id,
    ext,
    bytes: buffer.length,
    // 图片是临时附件，不对外暴露真实路径；读取一律走 readById
    expiresAt: new Date(Date.now() + TTL_MS).toISOString()
  }
}

const ID_RE = /^img_[a-f0-9]{16}$/

/**
 * 按 id 读回图片。
 * @returns {{buffer: Buffer, ext: string, dataUrl: string}|null}
 */
function readById(id) {
  const key = String(id || '')
  if (!ID_RE.test(key)) return null
  const exts = ['jpeg', 'png', 'webp']
  for (const ext of exts) {
    const file = path.join(UPLOAD_DIR, `${key}.${ext}`)
    if (!fs.existsSync(file)) continue
    const buffer = fs.readFileSync(file)
    const mime = ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`
    return { buffer, ext, dataUrl: `data:${mime};base64,${buffer.toString('base64')}` }
  }
  return null
}

/** 清理超过 TTL 的图片（由定时巡检调用） */
function cleanupExpired(now = Date.now()) {
  if (!fs.existsSync(UPLOAD_DIR)) return 0
  let removed = 0
  for (const name of fs.readdirSync(UPLOAD_DIR)) {
    const file = path.join(UPLOAD_DIR, name)
    try {
      const stat = fs.statSync(file)
      if (now - stat.mtimeMs > TTL_MS) {
        fs.unlinkSync(file)
        removed += 1
      }
    } catch (_) {
      /* 单个文件失败不影响整体 */
    }
  }
  return removed
}

module.exports = {
  UPLOAD_DIR,
  MAX_BYTES,
  TTL_MS,
  save,
  readById,
  cleanupExpired,
  sniff,
  decodeBase64
}
