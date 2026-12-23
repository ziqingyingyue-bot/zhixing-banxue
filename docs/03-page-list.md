# 页面清单 v1.1（按用户 20 条重构）

> 用户给定的 20 条为基准，落地为 **22 个路由**：新增 1 页（错题本列表，入口必需），拆分 1 处（注销从"协议/隐私/注销"中独立为流程页），其余合并处理见 §2。
> 5 个 Tab，5 个分包；首屏即问答，无启动页、无登录页。路由与 `docs/05-project-structure.md` 一致。

## 1. 路由表

| # | 页面 | 路由 | 包 | 优先级 | AI 依赖 | 数据源 / 说明 |
|---|---|---|---|---|---|---|
| 1 | 首页 · AI 学习问答 | pages/chat/index | 主包 | P0 | 必须 AI | 本地会话缓存 + `/api/chat/stream` + `/api/quota`；内含历史抽屉 |
| 2 | 错题本列表 | pages/mistake/index | 主包 | P0 | 不依赖 | `/api/mistakes` + 本地；筛选、排序、进入解析 |
| 3 | 错题录入 | subpkg-mistake/pages/edit/edit | mistake | P0 | 不依赖 | 本地草稿 + `/api/mistakes`；仅粘贴/手输 |
| 4 | 错题解析 | subpkg-mistake/pages/detail/detail | mistake | P0 | 必须 AI | `/api/mistakes/:id`；知识溯源、前置知识、分步讲解、掌握度 |
| 5 | 个性化推题 | subpkg-mistake/pages/practice/practice | mistake | P0 | AI 辅助 | `/api/practice`（规则引擎）+ AI 解释；**同页含「微复习卡」模式** |
| 6 | 学习报告 | subpkg-mistake/pages/report/report | mistake | P1 | AI 辅助 | `/api/report`（统计）+ AI 总结文案 |
| 7 | 红色知识日记首页 | pages/diary/index | 主包 | P0 | 不依赖 | `/api/daily-card` + 内容库；单卡，不做资讯流 |
| 8 | 红色卡片详情 | subpkg-diary/pages/detail/detail | diary | P0 | 必须 AI | 内容库 + `/api/cards/:id`；含卡片小问答（弹窗）、来源卡、AI 标识 |
| 9 | 红色日历回看 | subpkg-diary/pages/calendar/calendar | diary | P1 | 不依赖 | `/api/checkins` |
| 10 | 红色主题合集 | subpkg-diary/pages/topic/topic | diary | P1 | 不依赖 | 内容库（主题维度） |
| 11 | 心得编辑 | subpkg-diary/pages/note/note | diary | P1 | 不依赖 | `/api/card-interactions`；草稿本地保存 |
| 12 | 我的红色日记 | subpkg-diary/pages/mine/mine | diary | P1 | 不依赖 | `/api/card-interactions`；收藏、心得、打卡记录 |
| 13 | 红色书库首页 | pages/library/index | 主包 | P0 | 不依赖 | 内容库 + `/api/books`；分类、书单入口 |
| 14 | 书籍详情（导读版） | subpkg-library/pages/book/book | library | P0 | 必须 AI | `/api/books/:id`；元数据、目录、摘录、来源、导读问答、笔记半屏 |
| 15 | 主题书单 / 阅读路径 | subpkg-library/pages/list/list | library | P1 | 不依赖 | 内容库；书单详情 + 阅读路径顺序 |
| 16 | 我的书库 | subpkg-library/pages/mine/mine | library | P1 | 不依赖 | `/api/shelf`；阅读状态、笔记聚合 |
| 17 | 个人中心 / 账号与权益 | pages/mine/index | 主包 | P0 | 不依赖 | `/api/user` + `/api/entitlement`；含设置、数据导出、邀请入口 |
| 18 | 套餐与订单 | subpkg-mine/pages/plans/plans | mine | P0 | 不依赖 | `/api/plans` + `/api/orders`；订单展开、退款、未成年确认 |
| 19 | 支付结果 | subpkg-mine/pages/pay-result/pay-result | mine | P0 | 不依赖 | `/api/orders/:id`；iOS 占位分支 |
| 20 | 协议中心（隐私/协议/未成年/AI 说明） | subpkg-legal/pages/agreement/agreement | legal | P0 | 不依赖 | 静态文档，`?type=privacy\|terms\|minor\|ai`；四 tab 切换 |
| 21 | 注销账号 | subpkg-mine/pages/cancel/cancel | mine | P1 | 不依赖 | `/api/user/cancel`；冷静期、二次确认 |
| 22 | 客服与帮助 | subpkg-mine/pages/support/support | mine | P0 | 不依赖 | 微信客服 + FAQ 静态 + `/api/feedback` |

## 2. 与你 20 条的对应关系

| 你的条目 | 落地方式 |
|---|---|
| 1 首页/问答 | #1 |
| 2 错题录入 | #3 |
| 3 错题解析 | #4 |
| 4 个性化推题 | #5（**微复习卡并入同页**，切换「推题/复习」两个模式，不单开页） |
| 5 学习报告 | #6 |
| 6 日记首页 | #7 |
| 7 卡片详情 | #8（AI 小问答以弹窗形式，不单开页） |
| 8 日历回看 | #9 |
| 9 主题合集 | #10 |
| 10 心得编辑 | #11 |
| 11 我的红色日记 | #12 |
| 12 书库首页 | #13 |
| 13 书籍详情 | #14（书库笔记用半屏编辑，不单开页） |
| 14 主题书单/阅读路径 | #15 |
| 15 我的书库 | #16 |
| 16 个人中心/账号与权益 | #17（设置、数据导出、邀请入口内置，不单开页） |
| 17 套餐与订单 | #18（订单详情、退款在页内展开，不单开页） |
| 18 支付结果 | #19 |
| 19 隐私/协议/注销 | #20（三类文档参数化）+ #21（注销独立流程，因涉及二次确认与冷静期） |
| 20 客服与帮助 | #22 |
| **新增** | #2 错题本列表：错题本、微复习、推题、报告四个入口都需要它，否则录入后无回访路径 |

## 3. TabBar

| Tab | 页面 | 图标语义 |
|---|---|---|
| 1 问答 | pages/chat/index | 对话框 + 批注线 |
| 2 错题 | pages/mistake/index | 折角纸页 + 朱砂圈点 |
| 3 日记 | pages/diary/index | 日历 + 印章 |
| 4 书库 | pages/library/index | 书脊 |
| 5 我的 | pages/mine/index | 人像 + 页边 |

Tab 页必须在主包；自定义 TabBar，手动处理安全区。

## 4. 分包

| 包 | 页面 |
|---|---|
| 主包 | 1、2、7、13、17 + 全局组件 + tokens |
| subpkg-mistake | 3、4、5、6 |
| subpkg-diary | 8、9、10、11、12 |
| subpkg-library | 14、15、16 |
| subpkg-mine | 18、19、21、22 |
| subpkg-legal | 20 |

## 5. 开发批次

| 批次 | 页面 | 同时交付的基建 |
|---|---|---|
| B1 | #1 问答 | 设计 Token、zx-* 基础组件、request 封装、AI Adapter（mock）、本地缓存层、额度组件 |
| B2 | #2 错题本、#3 录入、#4 解析、#5 推题、#6 报告 | 解析任务态、规则引擎、知识溯源组件 |
| B3 | #7 日记、#8 卡片详情、#9 日历、#10 合集、#11 心得、#12 我的日记 | 已完成（v0.5.0，本地内容快照） |
| B4 | #13 书库、#14 书目、#15 书单、#16 我的书库 | 已完成（v0.6.0，书封占位/摘录卡/笔记半屏） |
| B5 | #17 个人中心、#18 套餐订单、#19 支付结果、#20 协议、#21 注销、#22 客服 | 权益校验、订单状态机、iOS 分支、协议文档 |
| B6 | 全量 | 已完成（v0.7.0：静态自检 + 19 页生命周期冒烟 + 48 条服务端单测；真机项见 docs/11） |

## 6. 边界与占位

- 问答页支持「拍照提问」（拍题交给视觉模型读懂），但全站仍无题库、答案匹配、相似题；路由与字段禁用搜题类命名。
- 错题录入仍只接受文字；拍照入口只出现在问答页。
- 书库只到元数据/目录/摘录/来源，无全文阅读、下载、语音。
- 日记是单卡 + 日历，不是资讯流。
- 首页历史用半屏抽屉，不占独立路由。
- 协议文档用原生页面渲染，不用 web-view。

## 7. 待补接口

- `/api/chat/stream` chunk 帧格式（推荐 `{delta, phase, done}`）
- 额度扣减幂等键
- 卡片/书库内容字段与人工复核状态枚举
- 规则引擎的推题参数与掌握度算法
