/**
 * 个人中心与账号生命周期：资料、数据导出、注销/撤销。
 */
const express = require('express')
const db = require('../db')
const { asyncHandler } = require('../middleware/error')
const { auth, requireFormal } = require('../middleware/auth')
const { AppError, ERR } = require('../lib/errors')
const users = require('../services/users')
const deletions = require('../services/deletions')

const router = express.Router()

router.get(
  '/profile',
  auth,
  asyncHandler(async (req, res) => {
    const user = await users.findById(req.user.id)
    res.json({ ok: true, data: { user: users.publicUser(user) } })
  })
)

router.patch(
  '/profile',
  auth,
  asyncHandler(async (req, res) => {
    const { nickname, avatarUrl } = req.body || {}
    const safeNickname = nickname === undefined ? undefined : String(nickname).trim().slice(0, 20)
    const safeAvatar = avatarUrl === undefined ? undefined : String(avatarUrl).slice(0, 500)
    const sets = []
    const params = []
    if (safeNickname !== undefined) {
      if (!safeNickname) throw new AppError('INVALID_PARAM', '昵称不能为空', 400)
      sets.push('nickname = ?')
      params.push(safeNickname)
    }
    if (safeAvatar !== undefined) {
      sets.push('avatar_url = ?')
      params.push(safeAvatar)
    }
    if (!sets.length) throw new AppError('INVALID_PARAM', '没有要更新的字段', 400)
    params.push(req.user.id)
    await db.query(`UPDATE users SET ${sets.join(', ')}, updated_at = NOW() WHERE id = ?`, params)
    const user = await users.findById(req.user.id)
    res.json({ ok: true, data: { user: users.publicUser(user) } })
  })
)

/** 学习记录/订单导出：正式账号，限制频率（接口层限频由调用方挂） */
router.get(
  '/export',
  auth,
  requireFormal,
  asyncHandler(async (req, res) => {
    const data = await users.exportData(req.openid)
    res.json({ ok: true, data })
  })
)

router.post(
  '/delete',
  auth,
  asyncHandler(async (req, res) => {
    const result = await deletions.applyDeletion(req.user)
    res.json({ ok: true, data: result })
  })
)

router.post(
  '/delete/cancel',
  auth,
  asyncHandler(async (req, res) => {
    const user = await users.findById(req.user.id)
    const result = await deletions.cancelDeletion(user)
    res.json({ ok: true, data: result })
  })
)

router.get(
  '/delete/status',
  auth,
  asyncHandler(async (req, res) => {
    const row = await deletions.deletionStatus(req.openid)
    // 前端 services/account.js 直接读 data.cooling / data.deleteAfter，
    // 这里保持扁平结构（原先包了一层 deletion，导致「冷静期」提示永远不显示）
    const cooling = !!(row && row.status === 'cooling')
    res.json({
      ok: true,
      data: {
        cooling,
        status: row ? row.status : null,
        deleteAfter: row && row.delete_after ? row.delete_after : '',
        createdAt: row ? row.created_at : null
      }
    })
  })
)

module.exports = router
