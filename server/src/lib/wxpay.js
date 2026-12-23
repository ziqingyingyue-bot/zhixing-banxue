/**
 * 微信支付 v3 最小实现：请求签名、JSAPI 参数、回调验签与 AES-256-GCM 解密、查单、关单、退款。
 * 不引入 SDK，所有报文按官方 v3 规范手写，便于审计。
 */
const crypto = require('crypto')
const fs = require('fs')

function loadKey(pathOrPem, type) {
  const pem = pathOrPem.includes('BEGIN ') ? pathOrPem : fs.readFileSync(pathOrPem, 'utf8')
  return type === 'private' ? crypto.createPrivateKey(pem) : crypto.createPublicKey(pem)
}

function signRsa(privateKey, message) {
  return crypto.sign('RSA-SHA256', Buffer.from(message, 'utf8'), privateKey).toString('base64')
}

function verifyRsa(publicKey, message, signature) {
  return crypto.verify('RSA-SHA256', Buffer.from(message, 'utf8'), publicKey, Buffer.from(signature, 'base64'))
}

function buildAuthorization({ mchid, serialNo, privateKey }, method, urlPath, body, { timestamp, nonce }) {
  const message = `${method}\n${urlPath}\n${timestamp}\n${nonce}\n${body}\n`
  const signature = signRsa(privateKey, message)
  return (
    `WECHATPAY2-SHA256-RSA2048 mchid="${mchid}",nonce_str="${nonce}",` +
    `timestamp="${timestamp}",serial_no="${serialNo}",signature="${signature}"`
  )
}

/** 小程序 wx.requestPayment 参数：注意签名串是 appId\ntimeStamp\nnonceStr\npackage\n */
function buildJsapiParams({ appId, privateKey }, prepayId, { timestamp, nonce }) {
  const pkg = `prepay_id=${prepayId}`
  const message = `${appId}\n${timestamp}\n${nonce}\n${pkg}\n`
  return {
    timeStamp: String(timestamp),
    nonceStr: nonce,
    package: pkg,
    signType: 'RSA',
    paySign: signRsa(privateKey, message)
  }
}

/** 回调验签：timestamp\nnonce\nrawBody\n */
function verifyNotifySignature(platformPublicKey, headers, rawBody) {
  const timestamp = headers['wechatpay-timestamp']
  const nonce = headers['wechatpay-nonce']
  const signature = headers['wechatpay-signature']
  if (!timestamp || !nonce || !signature) return false
  const message = `${timestamp}\n${nonce}\n${rawBody}\n`
  try {
    return verifyRsa(platformPublicKey, message, signature)
  } catch (_) {
    return false
  }
}

/** resource 解密：AES-256-GCM，ciphertext = 密文 + 16 字节 tag */
function decryptResource(apiV3Key, resource) {
  const { ciphertext, nonce, associated_data: aad } = resource || {}
  if (!ciphertext || !nonce) throw new Error('WXPAY_DECRYPT_INVALID')
  const buf = Buffer.from(ciphertext, 'base64')
  const tag = buf.subarray(buf.length - 16)
  const data = buf.subarray(0, buf.length - 16)
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(apiV3Key, 'utf8'), Buffer.from(nonce, 'utf8'))
  decipher.setAuthTag(tag)
  decipher.setAAD(Buffer.from(aad || '', 'utf8'))
  const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  return JSON.parse(plain)
}

function createWxPay(config) {
  if (!config) throw new Error('createWxPay 需要配置')
  const {
    appId,
    mchid,
    serialNo,
    privateKeyPath,
    platformCertPath,
    apiV3Key,
    notifyUrl,
    refundNotifyUrl,
    mock
  } = config

  let privateKey = null
  let platformPublicKey = null
  if (!mock) {
    privateKey = loadKey(privateKeyPath, 'private')
    platformPublicKey = loadKey(platformCertPath, 'public')
  }

  async function request(method, urlPath, payload) {
    const body = payload ? JSON.stringify(payload) : ''
    const timestamp = Math.floor(Date.now() / 1000)
    const nonce = crypto.randomBytes(16).toString('hex')
    const authorization = buildAuthorization(
      { mchid, serialNo, privateKey },
      method,
      urlPath,
      body,
      { timestamp, nonce }
    )
    const res = await fetch(`https://api.mch.weixin.qq.com${urlPath}`, {
      method,
      headers: {
        Authorization: authorization,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'zhixing-banxue/1.0'
      },
      body: body || undefined
    })
    const text = await res.text()
    if (!res.ok) {
      const err = new Error(`WXPAY_HTTP_${res.status}`)
      err.detail = text.slice(0, 500)
      throw err
    }
    return text ? JSON.parse(text) : {}
  }

  return {
    mock: !!mock,
    buildJsapiParams(prepayId, opts) {
      return buildJsapiParams({ appId, privateKey }, prepayId, opts)
    },
    async prepay({ orderNo, description, amountCents, openid }) {
      if (mock) return { prepay_id: `mock_prepay_${orderNo}` }
      return request('POST', '/v3/pay/transactions/jsapi', {
        appid: appId,
        mchid,
        description,
        out_trade_no: orderNo,
        notify_url: notifyUrl,
        amount: { total: amountCents, currency: 'CNY' },
        payer: { openid }
      })
    },
    async query(orderNo) {
      if (mock) return { trade_state: 'NOTPAY' }
      return request('GET', `/v3/pay/transactions/out-trade-no/${encodeURIComponent(orderNo)}?mchid=${mchid}`)
    },
    async close(orderNo) {
      if (mock) return {}
      return request('POST', `/v3/pay/transactions/out-trade-no/${encodeURIComponent(orderNo)}/close`, { mchid })
    },
    async refund({ orderNo, refundNo, amountCents, totalCents, reason }) {
      if (mock) return { refund_id: `mock_refund_${refundNo}`, status: 'SUCCESS' }
      return request('POST', '/v3/refund/domestic/refunds', {
        out_trade_no: orderNo,
        out_refund_no: refundNo,
        reason,
        amount: { refund: amountCents, total: totalCents, currency: 'CNY' },
        notify_url: refundNotifyUrl
      })
    },
    verifyNotify(headers, rawBody) {
      if (mock) return true
      return verifyNotifySignature(platformPublicKey, headers, rawBody)
    },
    decryptResource(resource) {
      return decryptResource(apiV3Key, resource)
    }
  }
}

module.exports = {
  createWxPay,
  buildAuthorization,
  buildJsapiParams,
  verifyNotifySignature,
  decryptResource,
  signRsa,
  verifyRsa
}
