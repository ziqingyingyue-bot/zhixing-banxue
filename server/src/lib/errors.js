/**
 * 统一业务错误。HTTP 状态与业务码分离，前端按 code 分支。
 */
class AppError extends Error {
  constructor(code, message, status = 400, extra = null) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.status = status
    this.extra = extra
  }
}

const ERR = {
  AUTH_REQUIRED: ['未登录或登录已过期', 401],
  FORBIDDEN: ['无权访问该资源', 403],
  IOS_BLOCKED: ['iOS 端暂不支持购买', 403],
  MINOR_CONSENT_REQUIRED: ['未满 18 周岁需监护人同意', 403],
  MINOR_LIMIT_EXCEEDED: ['超出未成年支付限额', 403],
  QUOTA_EXCEEDED: ['今日额度已用完', 429],
  RATE_LIMITED: ['操作太频繁，请稍后再试', 429],
  PRODUCT_NOT_FOUND: ['商品不存在或已下架', 404],
  ORDER_NOT_FOUND: ['订单不存在', 404],
  ORDER_STATE_CONFLICT: ['订单状态不允许该操作', 409],
  PAY_AMOUNT_MISMATCH: ['支付金额与订单不一致', 409],
  PHONE_ALREADY_BOUND: ['该手机号已绑定其他账号', 409],
  ACCOUNT_DELETING: ['账号注销中，请先撤销注销', 409],
  ACCOUNT_DELETED: ['账号已注销', 403],
  UNKNOWN_FEATURE: ['未知权益项', 400],
  LEDGER_NOT_FOUND: ['额度流水不存在', 404],
  ORDER_INVALID: ['订单商品数据异常', 500],
  REFUND_NOT_ALLOWED: ['当前订单不支持退款', 409],
  SMS_TOO_FREQUENT: ['验证码发送太频繁', 429],
  SMS_CODE_INVALID: ['验证码错误或已过期', 400],
  INVALID_PARAM: ['参数不合法', 400],
  AI_SCENARIO_NOT_ALLOWED: ['该功能未开放 AI 调用', 400],
  AI_INVALID_INPUT: ['请输入 1~2000 字的学习问题', 400],
  AI_REQUEST_DUPLICATED: ['该请求已处理，请重新发送', 409],
  AI_UPSTREAM_ERROR: ['AI 服务暂时不可用，请稍后重试', 502],
  AI_TIMEOUT: ['AI 响应超时，请重试', 504],
  AI_CONTENT_RISK: ['内容包含不适宜信息，已停止生成', 400],
  AI_CONTEXT_TOO_LONG: ['对话太长了，请开启新会话', 400],
  PAY_CHANNEL_ERROR: ['支付通道异常，请稍后再试', 502],
  SYNC_INVALID: ['同步数据不合法', 400],
  INVITE_INVALID: ['邀请码不存在或已失效', 400],
  INVITE_SELF: ['不能填写自己的邀请码', 400],
  INVITE_ALREADY_BOUND: ['已经填写过邀请码', 409]
}

function fail(code, message, status, extra) {
  const preset = ERR[code] || ['请求失败', 400]
  return new AppError(code, message || preset[0], status || preset[1], extra)
}

module.exports = { AppError, ERR, fail }
