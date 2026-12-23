const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const { buildJsapiParams, buildAuthorization, decryptResource, verifyNotifySignature, verifyRsa } = require('../src/lib/wxpay')

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
})
const privateKeyObj = crypto.createPrivateKey(privateKey)
const publicKeyObj = crypto.createPublicKey(publicKey)

test('JSAPI 支付参数签名可用公钥验签', () => {
  const params = buildJsapiParams({ appId: 'wx_test_app', privateKey: privateKeyObj }, 'prepay_123', {
    timestamp: 1700000000,
    nonce: 'abc123'
  })
  assert.equal(params.package, 'prepay_id=prepay_123')
  assert.equal(params.signType, 'RSA')
  const message = `wx_test_app\n1700000000\nabc123\nprepay_id=prepay_123\n`
  assert.equal(verifyRsa(publicKeyObj, message, params.paySign), true)
})

test('请求签名串符合微信 v3 规范', () => {
  const body = JSON.stringify({ appid: 'wx_test_app' })
  const header = buildAuthorization(
    { mchid: '1900000000', serialNo: 'SERIAL', privateKey: privateKeyObj },
    'POST',
    '/v3/pay/transactions/jsapi',
    body,
    { timestamp: 1700000000, nonce: 'nonce-1' }
  )
  assert.match(header, /^WECHATPAY2-SHA256-RSA2048 mchid="1900000000"/)
  const sig = /signature="([^"]+)"/.exec(header)[1]
  const message = `POST\n/v3/pay/transactions/jsapi\n1700000000\nnonce-1\n${body}\n`
  assert.equal(verifyRsa(publicKeyObj, message, sig), true)
})

test('回调验签拒绝篡改内容', () => {
  const raw = JSON.stringify({ id: 'notify_1' })
  const ts = '1700000000'
  const nonce = 'nonce_2'
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`${ts}\n${nonce}\n${raw}\n`), privateKeyObj).toString('base64')
  const headers = {
    'wechatpay-timestamp': ts,
    'wechatpay-nonce': nonce,
    'wechatpay-signature': signature
  }
  assert.equal(verifyNotifySignature(publicKeyObj, headers, raw), true)
  assert.equal(verifyNotifySignature(publicKeyObj, headers, raw + ' '), false)
  assert.equal(verifyNotifySignature(publicKeyObj, {}, raw), false)
})

test('回调 resource 使用 AES-256-GCM 解密', () => {
  const apiV3Key = '0123456789abcdef0123456789abcdef'
  const nonce = 'abcdefghijkl'
  const aad = 'transaction'
  const payload = { out_trade_no: 'ZX202610200001', trade_state: 'SUCCESS', amount: { total: 1900 } }

  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(apiV3Key, 'utf8'), Buffer.from(nonce, 'utf8'))
  cipher.setAAD(Buffer.from(aad, 'utf8'))
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()

  const decoded = decryptResource(apiV3Key, {
    ciphertext: Buffer.concat([encrypted, tag]).toString('base64'),
    nonce,
    associated_data: aad
  })
  assert.deepEqual(decoded, payload)

  assert.throws(
    () =>
      decryptResource(apiV3Key, {
        ciphertext: Buffer.concat([encrypted, crypto.randomBytes(16)]).toString('base64'),
        nonce,
        associated_data: aad
      }),
    /unable to authenticate|bad decrypt|Unsupported state/i
  )
})
