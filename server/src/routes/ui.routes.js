/**
 * 网页版答疑页：GET /ui/chat/:sessionId
 *
 * 只做一件事——把一个静态页面发给浏览器；页面里的 JS 自己去调
 * `POST /api/auth/login` 拿 token、再调 `POST /api/ai/chat` 读 NDJSON 流。
 * 服务端不在这里注入任何 AI 逻辑，避免和 /api/ai/chat 两套实现。
 *
 * 会话 ID 会作为 mock 登录的 deviceId（决定 openid），因此必须限制字符集，
 * 且不进数据库、不参与任何 SQL 拼接。
 */
const express = require('express')
const path = require('path')

const router = express.Router()
const PAGE = path.join(__dirname, '..', '..', 'ui', 'chat.html')
const SESSION_RE = /^[A-Za-z0-9_-]{1,64}$/

router.get('/', (req, res) => res.redirect('/ui/chat/demo'))

router.get('/chat/:sessionId', (req, res) => {
  const sid = String(req.params.sessionId || '')
  if (!SESSION_RE.test(sid)) {
    return res
      .status(400)
      .type('html')
      .send('<!doctype html><meta charset="utf-8"><p>会话 ID 只能包含字母、数字、下划线、短横线（1~64 位），例如 <a href="/ui/chat/demo">/ui/chat/demo</a>。</p>')
  }
  res.setHeader('Cache-Control', 'no-store')
  res.sendFile(PAGE)
})

module.exports = router
