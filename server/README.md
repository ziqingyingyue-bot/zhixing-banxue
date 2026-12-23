# 行知伴学 · 服务端（云托管 Node）

账号、权益、额度、微信支付、学习数据云同步与邀请归因的最小可上线实现。与 `docs/08-account-payment.md`、`docs/12-sync-invite.md` 配套，价格与放行规则全部以服务端为准。

## 快速开始

```bash
cd server
cp .env.example .env          # Windows PowerShell：Copy-Item .env.example .env
npm install
# 本地 MySQL（portable 8.4，免安装）：init 建数据目录与库，migrate 执行 001~012
npm run db init
npm run db migrate
npm run db check              # 实库校验：42 表 / 436 列 / utf8mb4
npm run dev
```

> 已有 MySQL 8 时可跳过 `npm run db init`，直接配 `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME` 后 `npm run migrate`。
> 完全没有数据库时，仍可先跑静态校验：`npm run check:migrations`。
> 本机实例的安装位置、启停与卸载见 `docs/14-local-database.md`。

默认 `PAY_MOCK=1`，无需商户号即可跑通「下单 → 模拟支付 → 发放权益 → 退款」全链路。

```bash
curl http://127.0.0.1:3000/api/health
curl http://127.0.0.1:3000/api/ready     # 数据库通了才返回 200
```

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/login` | wx.login code 换 token（静默） |
| POST | `/api/auth/phone/send-code` | 手动绑定手机号：发短信验证码 |
| POST | `/api/auth/bind-phone` | 一键手机号（getPhoneNumber code）或短信验证码绑定 |
| GET | `/api/auth/session` | 当前用户（含手机号掩码） |
| POST | `/api/auth/logout` | 吊销当前 token |
| GET/PATCH | `/api/me/profile` | 资料查看/修改 |
| GET | `/api/me/entitlements` | 会员 + 15 项权益/额度总览 |
| GET | `/api/me/quotas` | 额度总览（同上，字段更少） |
| GET | `/api/me/export` | 导出学习记录与订单（需正式账号） |
| POST | `/api/me/delete` | 申请注销（7 天冷静期） |
| POST | `/api/me/delete/cancel` | 撤销注销 |
| GET | `/api/me/delete/status` | 注销进度 |
| GET | `/api/products` | 商品列表（iOS 返回空 + 说明） |
| GET | `/api/products/features` | 权益矩阵 |
| POST | `/api/orders` | 创建订单并预支付（幂等 requestId） |
| GET | `/api/orders` | 我的订单 |
| GET | `/api/orders/:orderNo` | 订单详情 |
| GET | `/api/orders/:orderNo/query` | 主动查单，兜底掉单 |
| POST | `/api/orders/:orderNo/refund` | 退款申请（7 天内自动受理） |
| POST | `/api/pay/notify` | 微信支付回调（验签 + 解密 + 去重 + 发放） |
| POST | `/api/pay/refund-notify` | 退款回调 |
| POST | `/api/pay/mock-pay` | 仅 `PAY_MOCK=1 && NODE_ENV!=production` |
| GET | `/api/sync/state` | 云同步状态（会员权益） |
| GET | `/api/sync/pull?since=` | 按服务端游标增量拉取 |
| POST | `/api/sync/push` | 批量推送记录（LWW，≤300 条/次） |
| GET | `/api/invite/me` | 我的邀请码与直接邀请人数 |
| POST | `/api/invite/bind` | 绑定邀请码（需正式账号，双方各得 10 次 AI） |
| GET | `/api/health` | 存活探针：进程、版本、AI 熔断状态 |
| GET | `/api/ready` | 就绪探针：数据库不可用返回 503 |
| GET | `/api/metrics` | 指标/熔断/最近告警；需 `METRICS_TOKEN` + `x-metrics-token` |
| GET | `/ui/chat/:sessionId` | 网页版答疑页（静态 HTML，页面内自己调 `/api/auth/login` 与 `/api/ai/chat` 流式接口） |

统一响应：成功 `{ ok: true, data }`，失败 `{ ok: false, code, message }`。

## 安全与合规要点

- 微信支付 v3：APIv3Key 只用于 AES-256-GCM 解密；商户私钥读文件，不进代码、不进客户端。
- 回调：原始 body 验签 → 解密 → `notify_id` 唯一键去重 → 订单行锁 → 金额核对 → 同一事务内发放权益。
- 手机号：AES-256-GCM 落库，检索用 `HMAC/加盐 SHA-256`；日志与响应只出现掩码。
- token：HS256 + jti，数据库登记哈希；注销/合并账号时吊销。
- 限频：登录/发短信/下单在进程内限频；多实例部署需换成 Redis 或网关限频。
- 未成年：单笔/日/月限额，监护人同意留痕；退款路径与成人一致。
- iOS：`x-client-platform: ios` 时商品接口不返回价格，下单接口返回 403 `IOS_BLOCKED`。

## 支付链路（mock）

1. `POST /api/auth/login`（`WX_MOCK=1` 时 code 用 `mock_xxx`）拿 token。
2. `POST /api/orders` `{ productId, requestId, clientPlatform: 'android' }` 拿 `payParams`。
3. `POST /api/pay/mock-pay` `{ orderNo, amountCents }` 模拟支付成功。
4. `GET /api/me/entitlements` 看到会员/次数包已发放。
5. `POST /api/orders/:orderNo/refund` 退款，权益回收、订单 `refunded`。

真实支付时把 `PAY_MOCK=0`，配置商户号、证书路径、APIv3Key 与回调 HTTPS 域名；客户端把 `wx.requestPayment(payParams)` 的成功回调视为「支付已提交」，最终状态以 `/query` 与回调为准。

## 数据库

- `migrations/001~009`：基础表（身份、额度权益、商品、订单、AI 会话、错题、红色卡片、书库、报告反馈）。
- `migrations/010_account_payment.sql`：7 张账号支付表 + users/auth_tokens 扩展 + 商品种子；orders/products 的列已在 003/004 建好，010 不再重复 ALTER。
- `migrations/011_ai.sql`：AI 调用日志。
- `migrations/012_sync_invite.sql`：学习数据同步快照（`user_sync_items`）、邀请码与邀请关系；同步为记录级 LWW，集合类（收藏/打卡）整集合覆盖。
- 迁移执行器：`npm run migrate`（按文件名顺序，带 `schema_migrations` 版本表，可安全重复执行）。
- 版本表语义：只跑未应用的；文件校验和（sha256）不一致即拒绝；老库（已有 42 张业务表但无版本表）自动做基线，只补记录不重跑；`npm run migrate:status` 只读查看计划。
- 公开结构快照 `db/zhixing_banxue.sql`：保留表结构与索引，已移除业务数据、账号、订单与令牌；初始种子数据请通过迁移生成。不想跑迁移时可直接导入建立表结构：
  `mysql -u root -p --default-character-set=utf8mb4 < server/db/zhixing_banxue.sql`。
  数据目录（210 MB InnoDB 二进制，与版本/路径强绑定）不随包分发。

本地实例（portable MySQL 8.4，`docs/14-local-database.md` 有完整说明）：

```bash
npm run db status    # 版本 / 端口 / 字符集 / 库是否存在 / 表数量
npm run db init      # 首次：初始化数据目录 + 建库
npm run db start     # 开机后启动（未注册系统服务）
npm run db stop
npm run db migrate
npm run migrate:status  # 只看迁移计划（已应用 / 待执行 / 校验和漂移）
npm run db check     # 实库校验，依赖 information_schema
npm run db dump      # 导出 db/zhixing_banxue.sql（交付用快照）
```

两级校验：`check:migrations` 不连库，查编号/方言/字段清单；`check:db` 连真实库，查表与列是否真的建出来、字符集是否为 utf8mb4、种子商品是否写入。两者共用 `scripts/expected-schema.js` 的表/列清单。

已实测：MySQL 8.4.0，42 张表 / 436 列 / 4 个种子商品，`scripts/smoke-db.js` 端到端 15 项通过。

## 测试

```bash
npm test
```

- `features.test.js`：额度矩阵、周期切分、会员/免费/次数包优先级、试用与预览位。
- `order-state.test.js`：支付状态机，终态不可回退。
- `quota-policy.test.js`：额度耗尽不放行、会员额度优先。
- `wxpay.test.js`：v3 请求签名、JSAPI 签名、回调验签、AES-256-GCM 解密。
- `prompts.test.js`：7 场景白名单、权益映射、上下文注入与历史裁剪。
- `content.test.js`：红色卡片快照、`card_id` 资料组装、深度解读仅追加分析角度。
- `books.test.js`：书籍快照、`book_id` 资料组装、脉络梳理仅追加任务、未知书籍拒绝。
- `moderation.test.js` / `sse.test.js`：本地审核、SSE 跨 chunk 解析。
- `sync.test.js`：同步记录归一化、未来时间/超大 payload 拒绝、LWW 严格更新、游标。
- `invite.test.js`：邀请码字符集与长度、输入归一化、openid 脱敏。
- `circuit.test.js`：熔断阈值、冷却半开、探测失败重开、卡住探测恢复。
- `metrics.test.js` / `alerts.test.js`：计数/耗时快照、告警去重与历史。
- `reconcile.test.js`：订单账龄分流、缺权益订单、卡住的额度预扣。

当前 15 个测试文件、74 条断言通过（10 个文件用 `node:test`，5 个文件自带断言器打印计数）。在放开 `spawn` 的环境里可直接 `npm test`（即 `node --test`）；受限沙箱中逐个文件执行结果等价。

另有三个需要真实数据库/服务的冒烟脚本：

| 脚本 | 前置 | 覆盖 |
| --- | --- | --- |
| `node scripts/smoke-db.js` | MySQL 已迁移 + 服务端已启动 | 登录、绑手机号、下单、支付、权益、云同步、退款、邀请（15 项） |
| `node scripts/smoke-ai.js` | 服务端已启动 | AI/同步/邀请路由鉴权守卫 |
| `node scripts/smoke-observability.js` | 服务端已启动 | 探针、指标、熔断、告警 |

> 红色卡片快照：`npm run sync:red`（`node scripts/sync-red-content.js`），从 `miniprogram/mock/redcontent.js` 生成 `src/content/red-cards.json`；接入内容后台后可删除。
> 红色书库快照：`npm run sync:books`（`node scripts/sync-books.js`），从 `miniprogram/mock/books.js` 生成 `src/content/books.json`；接入内容后台后可删除。

## 网页版答疑页

浏览器直接打开 `http://127.0.0.1:3000/ui/chat/<sessionId>`（`/ui` 会跳到 `/ui/chat/demo`）。

- 页面是 `ui/chat.html` 静态单文件（无构建、无前端依赖），由 `src/routes/ui.routes.js` 发送。
- 打开后自己静默登录：`POST /api/auth/login`，`code=mock_<sessionId>`、`deviceId=<sessionId>`（依赖 `WX_MOCK=1`，生产需接真实微信授权）。
- 发送后调 `POST /api/ai/chat`，按 NDJSON 帧渲染：`phase` 变阶段标签、`delta` 逐段追加、`done` 显示 token 用量，`error` 直接提示错误码。
- 带「停止」按钮（abort → 服务端按已交付内容结算），额度显示在右上角。
- `sessionId` 限制 `[A-Za-z0-9_-]{1,64}`，同时作为 mock openid 的来源；非法时返回 400。
- 默认 `AI_MOCK=1`（本地引导式 mock 流）；要接真实上游需 `AI_MOCK=0` + `DSH_BASE_URL/DSH_API_KEY`，且生产环境强制 `MODERATION_PROVIDER=wechat`。

路由测试：`node --test test/ui.test.js`（5 条：页面钩子、非法 ID、长度边界、`/ui` 跳转、不泄露密钥）。

## 可观测性与熔断

- `/api/health`：存活 + 版本 + AI 熔断状态；不查数据库。
- `/api/ready`：`SELECT 1`，超时/失败 503，供云托管摘流。
- `/api/metrics`：需 `METRICS_TOKEN` 与 `x-metrics-token`；未配置 token 时 404，不暴露指标。
- AI 熔断：连续失败 `AI_CIRCUIT_THRESHOLD` 次后打开，冷却 `AI_CIRCUIT_COOLDOWN_MS`，半开只放 1 个探测；熔断期间请求在额度预扣前快速失败（503 `AI_UPSTREAM_ERROR`），不扣额度。
- 告警：`ALERT_WEBHOOK_URL` 可选；同一 key 在 `ALERT_MIN_INTERVAL_MS` 内去重；覆盖 AI 上游失败、熔断拒绝、支付回调失败、数据库不就绪、订单/权益/额度巡检异常。
- 巡检：每 10 分钟检查超时订单、已支付缺权益、卡住的 `reserved` 流水，只告警不自动改钱。
- 详细排障顺序见 `docs/13-observability.md`；冒烟：`node scripts/smoke-observability.js`。

## 部署（微信云托管）

1. 选择 Node 18+ 运行时，根目录 `server/`，启动命令 `node src/index.js`。
2. 环境变量按 `.env.example` 全量配置；`PAY_MOCK=0`，`WX_MOCK=0`，`NODE_ENV=production`。
3. 回调地址填公网 HTTPS：`/api/pay/notify`、`/api/pay/refund-notify`，并在商户平台配置。
4. 首次部署后执行迁移（可用一次性任务容器）：`npm run migrate`。
5. 健康检查 `/api/health`；日志里不得出现明文手机号/密钥。

## 已知边界

- 本地 MySQL 是单机开发实例（root 空密码、仅 127.0.0.1、未注册系统服务、无备份），生产必须换托管实例并改密码。
- 迁移没有 `schema_migrations` 版本表，重复执行靠 `IF NOT EXISTS` 与 010 的 `ADD COLUMN` 幂等，无法回滚。
- 对账/注销清理是进程内定时任务；多实例需分布式锁，并接入告警。
- 短信 provider 目前只有 mock，生产需接云厂商并在 `services/sms.js` 实现。
- 退款自动受理仅限支付后 7 天内；超期走人工客服（本代码不提供后台）。
- 订单列表分页为 LIMIT/OFFSET，数据量增大后改游标分页。
- 云同步未接领域表：错题/日记/书架/笔记的真实业务表尚未写入，当前只落 `user_sync_items`；接内容库与错题后台后再做映射。
- 同步冲突用客户端时间 LWW，设备时间被手动修改会影响覆盖结果；彻底解决需要服务端版本号（HLC/版本向量），当前不做。
- 邀请归因只校验「被邀请人已绑定手机号 + 未绑定过」，无法识别同一人多账号；正式运营需要设备/支付/手机号维度的风控。
