/**
 * NDJSON 流式解码
 * 服务端每行一个 JSON 帧，以 0x0A 分隔；小程序 onChunkReceived 给的是 ArrayBuffer，
 * 且一帧可能被拆到多个 chunk，这里做字节级缓存与 UTF-8 解码。
 */

function utf8Decode(bytes) {
  let out = ''
  let i = 0
  while (i < bytes.length) {
    const b = bytes[i]
    if (b < 0x80) {
      out += String.fromCharCode(b)
      i += 1
    } else if (b >= 0xc0 && b < 0xe0) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f))
      i += 2
    } else if (b >= 0xe0 && b < 0xf0) {
      out += String.fromCharCode(
        ((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f)
      )
      i += 3
    } else if (b >= 0xf0) {
      const cp =
        ((b & 0x07) << 18) |
        ((bytes[i + 1] & 0x3f) << 12) |
        ((bytes[i + 2] & 0x3f) << 6) |
        (bytes[i + 3] & 0x3f)
      const v = cp - 0x10000
      out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff))
      i += 4
    } else {
      i += 1
    }
  }
  return out
}

/**
 * 正规化输入为 Uint8Array。
 *
 * 为什么需要：正常流式下 onChunkReceived 给 ArrayBuffer，但兼容路径（整包回在 success）
 * 拿到的可能是字符串。`new Uint8Array('字符串')` 会把字符串当长度、产生空数组，
 * 整个解码器就静默失效 —— 表现为「一直没回答」，很容易被误判成网络问题。
 */
function toBytes(input) {
  if (!input) return new Uint8Array(0)
  if (typeof input === 'string') {
    // 手写 UTF-8 编码，避免依赖 TextEncoder（部分基础库没有）
    const out = []
    for (let i = 0; i < input.length; i += 1) {
      let code = input.charCodeAt(i)
      // 处理代理对
      if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
        const next = input.charCodeAt(i + 1)
        if (next >= 0xdc00 && next <= 0xdfff) {
          code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00)
          i += 1
        }
      }
      if (code < 0x80) {
        out.push(code)
      } else if (code < 0x800) {
        out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
      } else if (code < 0x10000) {
        out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
      } else {
        out.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f)
        )
      }
    }
    return new Uint8Array(out)
  }
  if (input instanceof Uint8Array) return input
  // ArrayBuffer 或类型化数组视图
  return new Uint8Array(input)
}

function createNdjsonDecoder(onFrame) {
  let carry = new Uint8Array(0)

  return function push(chunk) {
    const incoming = toBytes(chunk)
    if (!incoming.length) return
    const merged = new Uint8Array(carry.length + incoming.length)
    merged.set(carry, 0)
    merged.set(incoming, carry.length)

    let start = 0
    for (let i = 0; i < merged.length; i += 1) {
      if (merged[i] === 0x0a) {
        const line = utf8Decode(merged.subarray(start, i)).trim()
        start = i + 1
        if (line) {
          try {
            onFrame(JSON.parse(line))
          } catch (e) {
            // 单帧损坏不影响后续帧
          }
        }
      }
    }
    carry = merged.subarray(start)
  }
}

module.exports = { createNdjsonDecoder, utf8Decode, toBytes }
