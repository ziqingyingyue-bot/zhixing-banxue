# 05 · 项目目录结构 v1.0

> 技术基线（已确认）：原生微信小程序 + 云托管 Node 18（SSE）+ MySQL 8 + Redis 7 + Mock 优先。
> 交付：完整可运行项目 + 文档；部署文档单独给，不由我执行部署。

## 1. 顶层结构

```
zhixing-banxue/
├─ miniprogram/              # 小程序项目根（开发者工具直接打开）
├─ server/                   # 云托管 Node BFF
├─ docs/                     # 设计、页面、接入、结构、库表、接口、部署文档
├─ deploy/                   # docker-compose / nginx / 环境变量说明
├─ .gitignore
└─ README.md
```

## 2. 小程序端

```
miniprogram/
├─ app.js                    # 启动：静默登录、token 恢复、mock 开关、全局事件
├─ app.json                  # 页面、分包、custom tabBar、lazyCodeLoading
├─ app.wxss                  # 引入 styles/tokens.wxss
├─ project.config.json
├─ sitemap.json
│
├─ pages/                    # 主包（5 个 Tab）
│  ├─ chat/index.*           # 1 首页 · AI 学习问答
│  ├─ mistake/index.*        # 2 错题本列表
│  ├─ diary/index.*          # 7 红色日记首页
│  ├─ library/index.*        # 13 红色书库首页
│  └─ mine/index.*           # 17 个人中心
│
├─ subpkg-mistake/pages/
│  ├─ edit/edit.*            # 3 错题录入
│  ├─ detail/detail.*        # 4 错题解析
│  ├─ practice/practice.*    # 5 个性化推题（含微复习模式）
│  └─ report/report.*        # 6 学习报告
│
├─ subpkg-diary/pages/
│  ├─ detail/detail.*        # 8 卡片详情（含 AI 小问答弹窗）
│  ├─ calendar/calendar.*    # 9 日历回看
│  ├─ topic/topic.*          # 10 主题合集
│  ├─ note/note.*            # 11 心得编辑
│  └─ mine/mine.*            # 12 我的红色日记
│
├─ subpkg-library/pages/
│  ├─ book/book.*            # 14 书籍详情（导读版）
│  ├─ list/list.*            # 15 主题书单 / 阅读路径
│  └─ mine/mine.*            # 16 我的书库
│
├─ subpkg-mine/pages/
│  ├─ plans/plans.*          # 18 套餐与订单
│  ├─ pay-result/pay-result.*# 19 支付结果
│  ├─ cancel/cancel.*        # 21 注销账号
│  └─ support/support.*      # 22 客服与帮助
│
├─ subpkg-legal/pages/
│  └─ doc/doc.*              # 20 协议中心（privacy/terms/minor/ai）
│
├─ custom-tab-bar/           # 自定义底栏（朱砂选中态，安全区适配）
│  ├─ index.js  index.wxml  index.wxss  index.json
│
├─ components/
│  ├─ zx-button/             # 主/次/文字/危险 按钮，loading/disabled
│  ├─ zx-card/               # 纸面卡片，描边不投影
│  ├─ zx-tag/                # 标签（学科/状态/来源）
│  ├─ zx-input/              # 输入框，错误态，计数
│  ├─ zx-modal/              # 弹窗（AI 小问答、确认、退款）
│  ├─ zx-toast/
│  ├─ zx-skeleton/           # 骨架屏
│  ├─ zx-empty/              # 空态
│  ├─ ai-message/            # 流式消息气泡：光标、phase、重试、续写
│  ├─ ai-badge/              # AI 生成标识（内容级/文案级）
│  ├─ quota-bar/             # 剩余次数指引
│  ├─ source-label/          # 来源标注（卡片/书/摘录）
│  ├─ paywall/               # 增值功能标识与拦截
│  ├─ plan-card/             # 套餐卡（价格/有效期/不自动续费）
│  ├─ benefit-compare/       # 权益对比
│  ├─ ios-pay-tip/           # iOS 隐藏支付友好提示
│  ├─ red-card/              # 4:5 每日卡
│  ├─ checkin-stamp/         # 打卡印章动效
│  ├─ calendar-grid/         # 日历网格
│  ├─ book-card/             # 书封 + 元数据
│  └─ excerpt-card/          # 摘录卡（≤300 字）
│
├─ services/                 # 页面只调 service，不直接 wx.request
│  ├─ api.js                 # 统一 request：token、重试、错误映射
│  ├─ auth.js                # 静默登录、游客 token、正式账号绑定
│  ├─ ai.js                  # 流式问答（NDJSON 切帧、abort、resume）
│  ├─ quota.js               # 额度查询
│  ├─ mistake.js             # 错题 CRUD、解析、推题、报告
│  ├─ diary.js               # 卡片、打卡、日历、心得
│  ├─ library.js             # 书库、书单、书架、笔记
│  ├─ payment.js             # 套餐、下单、支付、结果轮询
│  ├─ user.js                # 协议同意、导出、注销、客服
│  └─ storage.js             # 本地缓存（会话/草稿/设备 id）
│
├─ utils/
│  ├─ ndjson.js              # 字节级行切分 + UTF-8 解码
│  ├─ format.js              # 时间、金额、剩余小时
│  ├─ uuid.js
│  ├─ event-bus.js           # 额度变化、登录态变化广播
│  └─ guard.js               # 路由参数校验、场景白名单前端侧
│
├─ styles/
│  ├─ tokens.wxss            # --zx-* 变量（亮/暗）
│  ├─ typography.wxss        # 字号层级
│  └─ mixins.wxss            # 通用工具类
│
├─ mock/                     # 无后端时全功能可跑
│  ├─ chat.js                # 逐字流式模拟
│  ├─ mistakes.js
│  ├─ cards.js               # 20 条示例卡片
│  ├─ books.js               # 10 本示例书 + 摘录
│  ├─ practice.js
│  ├─ plans.js
│  └─ index.js               # useMock 开关
│
└─ assets/
   ├─ icons/                 # 线性图标，2px，无 emoji
   └─ templates/             # 6 套受控配图模板
```

### 2.1 app.json 关键片段

```json
{
  "pages": [
    "pages/chat/index",
    "pages/mistake/index",
    "pages/diary/index",
    "pages/library/index",
    "pages/mine/index"
  ],
  "subpackages": [
    { "root": "subpkg-mistake", "name": "mistake",
      "pages": ["pages/edit/edit", "pages/detail/detail", "pages/practice/practice", "pages/report/report"] },
    { "root": "subpkg-diary", "name": "diary",
      "pages": ["pages/detail/detail", "pages/calendar/calendar", "pages/topic/topic", "pages/note/note", "pages/mine/mine"] },
    { "root": "subpkg-library", "name": "library",
      "pages": ["pages/book/book", "pages/list/list", "pages/mine/mine"] },
    { "root": "subpkg-mine", "name": "mine",
      "pages": ["pages/plans/plans", "pages/pay-result/pay-result", "pages/cancel/cancel", "pages/support/support"] },
    { "root": "subpkg-legal", "name": "legal",
      "pages": ["pages/doc/doc"] }
  ],
  "tabBar": { "custom": true, "color": "#6B615A", "selectedColor": "#B5392D",
    "list": [
      { "pagePath": "pages/chat/index", "text": "问答" },
      { "pagePath": "pages/mistake/index", "text": "错题" },
      { "pagePath": "pages/diary/index", "text": "日记" },
      { "pagePath": "pages/library/index", "text": "书库" },
      { "pagePath": "pages/mine/index", "text": "我的" }
    ]
  },
  "lazyCodeLoading": "requiredComponents",
  "darkmode": false
}
```

### 2.2 页面与文件映射

| 页 | 路由 | 四件套 |
|---|---|---|
| 1 问答 | pages/chat/index | index.wxml/.wxss/.js/.json |
| 2 错题本 | pages/mistake/index | 同上 |
| 3 录入 | subpkg-mistake/pages/edit/edit | 同上 |
| 4 解析 | subpkg-mistake/pages/detail/detail | 同上 |
| 5 推题 | subpkg-mistake/pages/practice/practice | 同上 |
| 6 报告 | subpkg-mistake/pages/report/report | 同上 |
| 7 日记首页 | pages/diary/index | 同上 |
| 8 卡片详情 | subpkg-diary/pages/detail/detail | 同上 |
| 9 日历 | subpkg-diary/pages/calendar/calendar | 同上 |
| 10 合集 | subpkg-diary/pages/topic/topic | 同上 |
| 11 心得 | subpkg-diary/pages/note/note | 同上 |
| 12 我的日记 | subpkg-diary/pages/mine/mine | 同上 |
| 13 书库首页 | pages/library/index | 同上 |
| 14 书籍详情 | subpkg-library/pages/book/book | 同上 |
| 15 书单 | subpkg-library/pages/list/list | 同上 |
| 16 我的书库 | subpkg-library/pages/mine/mine | 同上 |
| 17 个人中心 | pages/mine/index | 同上 |
| 18 套餐订单 | subpkg-mine/pages/plans/plans | 同上 |
| 19 支付结果 | subpkg-mine/pages/pay-result/pay-result | 同上 |
| 20 协议中心 | subpkg-legal/pages/doc/doc | 同上，`?type=privacy\|terms\|minor\|ai` |
| 21 注销 | subpkg-mine/pages/cancel/cancel | 同上 |
| 22 客服 | subpkg-mine/pages/support/support | 同上 |

### 2.3 请求链路

```
页面 → services/xxx.js → services/api.js（token、X-Request-Id、超时、错误码映射）
     → BFF /api/*  → MySQL / Redis / DSH
读操作失败：本地缓存兜底；写操作失败：队列重试 + 明确提示。
```

## 3. 服务端

```
server/
├─ src/
│  ├─ index.js               # 启动、端口、优雅退出
│  ├─ app.js                 # express 装配、中间件顺序
│  ├─ config/index.js        # env 读取与校验（缺 Key 启动即失败）
│  ├─ routes/
│  │  ├─ ai.route.js         # POST /api/ai/chat（流式）、/api/ai/continue
│  │  ├─ auth.route.js       # POST /api/auth/login、/guest、/bind-phone
│  │  ├─ quota.route.js      # GET /api/quota
│  │  ├─ mistake.route.js    # CRUD + /analyze + /practice + /report
│  │  ├─ diary.route.js      # 卡片、打卡、日历、心得
│  │  ├─ library.route.js    # 书、书单、书架、笔记、导读
│  │  ├─ order.route.js      # 套餐、下单、订单查询
│  │  ├─ pay.route.js        # 支付回调、退款、结果
│  │  ├─ user.route.js       # 协议、导出、注销、客服
│  │  └─ health.route.js     # /healthz（DB/Redis/DSH 探活）
│  ├─ middleware/
│  │  ├─ auth.js             # token 校验、游客/正式识别
│  │  ├─ rate-limit.js       # 三维度滑窗
│  │  ├─ idempotency.js      # X-Request-Id 去重
│  │  ├─ validate.js         # 入参 schema
│  │  ├─ error.js            # 统一错误出口
│  │  └─ request-id.js
│  ├─ services/
│  │  ├─ ai.service.js       # 编排：校验→Prompt→适配器→帧转换→计量
│  │  ├─ prompt.service.js   # 模板加载、裁剪、注入防护
│  │  ├─ quota.service.js    # 预扣/结算/返还
│  │  ├─ entitlement.service.js
│  │  ├─ safety.service.js   # 本地词库 + msgSecCheck 适配
│  │  ├─ circuit.service.js  # 熔断与降级
│  │  ├─ mistake.service.js
│  │  ├─ diary.service.js
│  │  ├─ book.service.js
│  │  ├─ report.service.js
│  │  ├─ order.service.js
│  │  ├─ pay.service.js      # 微信支付 v3 签名/回调验签/退款
│  │  └─ user.service.js     # 导出、注销、删除执行
│  ├─ adapter/
│  │  ├─ index.js            # 按 DSH_MODE 选择实现，统一接口
│  │  ├─ dsh.adapter.js      # 唯一含 DSH 细节，DSH-API-TODO
│  │  ├─ mock.adapter.js
│  │  └─ cache.adapter.js    # 降级：缓存知识/固定话术
│  ├─ prompts/
│  │  ├─ common.js  qa.js  mistake.js  card.js  book.js  report.js  image.js
│  │  └─ index.js
│  ├─ db/
│  │  ├─ mysql.js            # 连接池、事务、慢查询日志
│  │  ├─ redis.js
│  │  ├─ migrations/         # 与 docs/06 一一对应的 SQL
│  │  │  ├─ 001_init.sql
│  │  │  ├─ 002_ai.sql
│  │  │  ├─ 003_mistake.sql
│  │  │  ├─ 004_content.sql
│  │  │  └─ 005_order.sql
│  │  └─ seed/               # 20 卡片、10 书、演示账号
│  ├─ utils/
│  │  ├─ logger.js           # 脱敏：只记 hash/长度/耗时
│  │  ├─ crypto.js
│  │  ├─ lock.js
│  │  └─ result.js
│  └─ constants/             # 场景、错误码、状态枚举（与前端共享口径）
├─ test/
│  ├─ unit/                  # prompt 裁剪、额度、错误映射
│  ├─ integration/           # 流式契约、限流、支付回调
│  └─ fixtures/
├─ Dockerfile
├─ package.json
└─ .env.example
```

## 4. docs 与 deploy

```
docs/
├─ 01-design-system.md       # 设计系统 v1.0（已交付）
├─ 02-page-prompt-template.md
├─ 03-page-list.md           # 22 路由
├─ 04-harness-integration.md # DSH 接入
├─ 05-project-structure.md   # 本文件
├─ 06-database-schema.md
├─ 07-api-contract.md        # 下一步
└─ 08-deploy.md              # 部署步骤（不含执行）

deploy/
├─ docker-compose.yml        # mysql / redis / server / nginx
├─ nginx.conf                # HTTPS、SSE 关闭缓冲
└─ env.example
```

## 5. 约定

- 组件前缀 `zx-`；页面样式只允许引用 tokens 变量，禁硬编码色值。
- 页面不直接 `wx.request`；所有网络走 `services/`。
- 字号 px、间距 rpx（设计系统既定）。
- AI 场景字符串集中定义：`src/constants/scenarios.js`（服务端）与 `utils/guard.js`（前端）同源维护。
- 每个页面四件套齐全，`index.json` 显式 `usingComponents`，禁用全局组件隐式注入。
- mock 开关：`app.globalData.useMock = true` 时不发网络请求，直接走 `mock/`，用于无后端演示。
- 所有金额以「分」为单位传递与存储，展示层再转换。

## 6. 实现偏差（v0.6.0 实际目录）

本文是目标结构；截至 v0.6.0 实际落盘如下，差异以本节为准。

### 6.1 小程序端

```
miniprogram/
├─ pages/{chat,mistake,diary,library,mine}/
├─ subpkg-mistake/pages/{edit,detail,practice,report}/
├─ subpkg-diary/pages/{detail,calendar,topic,note,mine}/
├─ subpkg-library/pages/{book,list,mine}/
├─ subpkg-mine/pages/membership/
├─ subpkg-legal/pages/agreement/        # 四类协议参数化（?type=）
├─ components/{zx-button,zx-card,zx-tag,zx-empty,zx-skeleton,zx-modal,ai-badge,ai-message,kp-trace,source-card}/
├─ services/{api,auth,ai,quota,mistake,red,library,account,entitlement,payment,track,storage}.js
├─ mock/{ai.mock.js,mistakes.js,redcontent.js,red.mock.js,books.js,library.mock.js}
└─ utils/{id,ndjson,format,platform}.js
```

未建：`utils/event-bus.js`、`utils/guard.js`、`custom-tab-bar/`（实际用原生 tabBar）。

页面级验证：`scripts/smoke-pages.js` 用 Node 桩加载 19 个页面并跑生命周期；`scripts/validate.js` 额外检查相对 `require` 能否解析（分包页面 `../` 层数最易写错）。

### 6.2 服务端

```
server/
├─ src/routes/{auth,account,products,orders,pay,me,ai,sync,invite}.routes.js
├─ src/services/{users,entitlements,quota,orders,refunds,deletions,wechat,sms,sync,invite,maintenance}.js
├─ src/adapter/{dsh.js,mock.js}
├─ src/lib/{errors,features,jwt,crypto,wxpay,prompts,moderation,sync,invite,metrics,circuit,ai-breaker,alerts,reconcile}.js
├─ src/content/{cards.js,books.js,red-cards.json,books.json}
├─ src/middleware/{auth,feature,rate-limit,error}.js
├─ src/{app,index,config,db}.js + src/jobs/reconcile.js
├─ migrations/{001_identity.sql ... 012_sync_invite.sql}
├─ scripts/{sync-red-content.js,sync-books.js,smoke-ai.js,smoke-observability.js,check-migrations.js,migrate.js}
└─ test/{features,order-state,quota-policy,wxpay,prompts,content,books,moderation,sse,sync,invite,circuit,metrics,alerts,reconcile}.test.js
```

未建：`prompts/` 独立目录（实际在 `lib/prompts.js`）、`db/migrations`（实际 `migrations/` 与 `scripts/migrate.js`）、`constants/`、`Dockerfile`、`deploy/`。

### 6.3 docs 实际清单

`01`–`11` 已交付；**不存在** `07-api-contract.md`、`08-deploy.md`（`07` 为红色模块方案）。接口契约见 `server/README.md` 与各路由实现。

