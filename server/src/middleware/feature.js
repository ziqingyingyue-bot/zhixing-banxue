/**
 * 权益中间件：AI 路由挂 requireFeature('ai_chat') 之类，放行但把 access 附到 req。
 * 真正的预扣由 services/quota.reserve 完成，这里只做"是否可访问"判断，
 * 避免先扣后拒造成无谓流水。
 */
const entitlements = require('../services/entitlements')
const { AppError, ERR } = require('../lib/errors')

function requireFeature(feature) {
  return async function featureGuard(req, res, next) {
    try {
      const access = await entitlements.checkFeature(req.openid, feature, {
        formal: !!req.user.formal_at
      })
      if (!access.allowed) {
        throw new AppError('QUOTA_EXCEEDED', '该功能需要会员或次数包，可在「我的」查看权益', 403, {
          feature,
          source: access.source,
          vipActive: access.vipActive
        })
      }
      req.access = access
      next()
    } catch (err) {
      next(err)
    }
  }
}

module.exports = { requireFeature }
