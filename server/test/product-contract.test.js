/**
 * 商品接口的字段契约。
 *
 * 背景：数据库列是 snake_case（price_cents），客户端按 camelCase（priceCents）读取。
 * 商品接口曾把数据库行原样返回，导致会员页 `item.priceCents / 100` 得到 NaN，
 * 页面显示「NaN 元」。这类问题不报错、不打日志，只能靠契约测试守住。
 */
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8')
}

test('商品接口对外返回 camelCase 字段', () => {
  const src = read('src/routes/products.routes.js')
  // 必须有序列化函数，且输出驼峰键
  assert.match(src, /function serializeProduct/)
  for (const key of ['priceCents', 'quotaAmount', 'durationDays', 'sortOrder']) {
    assert.match(src, new RegExp(`${key}:\\s*Number\\(row\\.`), `应输出 ${key}`)
  }
})

test('商品接口不再把数据库行原样返回', () => {
  const src = read('src/routes/products.routes.js')
  // 危险写法：items 直接来自 listProducts()
  assert.ok(
    !/const items = await orders\.listProducts\(\)[\s\S]{0,80}items,\s*iosBlocked/.test(src),
    '不应把 listProducts() 的行直接塞进响应'
  )
  assert.match(src, /rows\.map\(serializeProduct\)/)
})

test('会员页读取的字段名与接口一致', () => {
  const page = read('../miniprogram/subpkg-mine/pages/membership/membership.js')
  // 页面读驼峰，接口也就必须给驼峰
  assert.match(page, /item\.priceCents/)
  assert.match(page, /item\.quotaAmount/)
  assert.match(page, /item\.durationDays/)
})

test('订单接口同样是 camelCase（与商品保持一致）', () => {
  const src = read('src/routes/orders.routes.js')
  assert.match(src, /orderNo:\s*order\.order_no/)
  assert.match(src, /amountCents:\s*order\.amount_cents/)
})

test('价格字段是数字，不是字符串', () => {
  const src = read('src/routes/products.routes.js')
  // Number(...) 包裹，避免 MySQL decimalNumbers 配置变化时退化成字符串导致 NaN
  assert.match(src, /priceCents:\s*Number\(row\.price_cents\)/)
  assert.match(src, /quotaAmount:\s*Number\(row\.quota_amount\)/)
})
