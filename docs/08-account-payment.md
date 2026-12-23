# 08 · 账号与支付体系 v2.0（实现定稿）

> 本文按「账号架构 → 收费模型 → 权益矩阵 → 支付流程 → 数据库 → 接口 → 代码 → 测试清单」组织，作为 B5 批次的唯一实现依据。
> 关联文档：额度预扣协议见 `04-harness-integration.md`；表结构全景见 `06-database-schema.md`；内容审核角色与状态机见 `07-red-modules.md` §5；四专项验收入口见 `09-test-acceptance.md`。
> 已定参数：企业主体 + 微信支付；云托管 Node + MySQL 8；免费 AI 20 次/天；会员 ¥19/月、所有 AI 功能共用 21 万 token/天；iOS 隐藏支付；注销冷静期 7 天；价格一律服务端下发。

## 1. 账号架构

### 1.1 身份模型

```
users（一人一行，游客/正式共用）
  id, openid(首个登录 openid), phone_enc(AES-GCM), phone_hash(SHA-256+salt, 唯一),
  status: guest | formal | pending_verify | deleting | deleted
  age_band, grade, subject_focus, formal_at, ...

user_openids（多设备/换机时一个用户可对应多个 openid）
  id, user_id, openid(唯一), last_login_at, created_at

auth_tokens（token 可吊销）
  token_hash, openid, jti(唯一), kind(guest|user), device_id, expires_at, revoked_at

account_deletions（注销申请，冷静期可撤销）
data_export_jobs（学习记录/订单导出，7 天过期）
```

原则：

- 前端、接口响应、日志、埋点中**不得出现 openid、session_key**；服务端只在必要处使用，日志默认打码。
- 游客态不写手机号；`phone_enc` 只在绑定/退款/核验时解密，解密动作写审计日志。
- 同一手机号只允许一个正式账号；`phone_hash` 唯一索引兜底。

### 1.2 静默登录

```
小程序 wx.login → code
  → POST /api/auth/wx-login { code, deviceId }
  → 服务端 jscode2session 换 openid（session_key 不落库、不出服务端）
  → 先查 user_openids；无则 upsert users(guest) + user_openids
  → 签发 JWT(HS256, 7d, 载荷 uid/role/jti)，写 auth_tokens(token_hash)
  → 返回 { token, role, expiresAt, profile: { nickname?, avatarUrl?, maskedPhone? } }
```

- 冷启动最多一次网络请求；失败不阻塞问答页（本地游客模式继续可用，额度按本机计数）。
- 401 时前端静默重登一次，仍失败则降级为本地模式，不弹登录页。

### 1.3 正式账号绑定

**主路径（微信一键）**

1. 仅在用户主动点击「绑定手机号」后调用 `open-type="getPhoneNumber"`（`zx-button` 透传 open-type）。
2. 回调 `e.detail.code` → `POST /api/account/bind-phone { code }`。
3. 服务端用 `stable_token` 取 access_token → `getuserphonenumber` 换手机号 → 加密入库、置 `status=formal`、写 `formal_at`。
4. 事务内：绑定 `user_openids`、迁移游客数据（见 1.4）、吊销旧 token 并签发新 token。
5. 返回脱敏手机号（`138****0000`）。

**拒绝授权**

- 回调 `errMsg` 含 deny 时：不阻断、不重复拉起；弹层给两个出口：「暂不授权，继续使用」与「手动输入手机号」。
- 体验与正式账号一致（免费功能不因未绑定而降级），仅购买/同步/退款/注销需要正式账号。

**手动兜底**

```
POST /api/account/phone/send-code { phone }   → 60s 内不可重发，每日 5 次
POST /api/account/phone/verify    { phone, code } → 通过后走同一绑定事务
```

- 验证码存 `sms_codes.code_hash`，5 分钟过期，最多 5 次尝试；短信通道不可用时进入 `pending_verify`：可跨设备恢复数据，但**不可支付**，后台人工核验后升级为 `formal`。
- 手机号格式校验在服务端做（中国大陆 11 位），客户端只做输入提示。

### 1.4 数据迁移与多设备合并

**游客 → 正式（同设备）**

- 绑定事务内把该 openid 归属从游客 user 迁移到正式 user；本地数据不删除，迁移接口可重试。
- 客户端可另调 `POST /api/account/migrate { requestId, mistakes, chatSessions, notes }`（≤2MB，requestId 幂等），失败提示「稍后重试」，不阻塞使用。

**换机（新 openid + 同一手机号）**

- 新设备静默登录得到 guest；手动或一键绑定手机号时，服务端按 `phone_hash` 找到已有 user。
- 合并规则：目标（已有正式账号）保留 `users.id`；把新 openid 写入 `user_openids`；按表迁移游客数据（`chat_sessions/chat_messages/mistakes/review_cards/bookshelf/book_notes/card_notes/orders/entitlements`），`quotas` 取 `used` 较大值合并；全程单事务。
- 若目标账号处于 `deleting`：返回 409 `ACCOUNT_DELETING`，提示先撤销注销。
- 合并后旧 token 全部吊销，仅新 token 有效。

**冲突**

- 手机号已绑定且不允许合并的场景（如目标账号已被封禁）返回 409 `PHONE_ALREADY_BOUND`，不自动覆盖。

### 1.5 Token 与安全

| 项 | 约定 |
|---|---|
| 类型 | JWT HS256，密钥仅服务端 `.env` |
| 载荷 | `uid / role(guest\|user) / jti / iat / exp` |
| 有效期 | 7 天；过期静默重登 |
| 传输 | `Authorization: Bearer <token>`；仅 HTTPS |
| 吊销 | 注销、换绑、合并即吊销；`auth_tokens.revoked_at` 非空即失效 |
| 存储 | 小程序 `storage` 的 `zx_session`；不使用 URL 携带 token |
| 限流 | openid/IP/设备三维；游客 5 次/分、30 次/天（AI 调用） |

### 1.6 注销、删除与导出

```
正式账号 → 我的 → 账号与安全 → 注销账号
  → 影响说明 → 输入「注销」二次确认 → deleting（冷静期 7 天）
  → 冷静期内登录即自动撤销 → 到期任务物理删除
```

- 冷静期内账号只读：可查看历史，不可发起新购买、不可绑定换绑。
- 删除范围：账号资料、会话、错题、复习卡、日记与笔记、书库、未消费权益；`orders/payment_notifies/refunds` 按法务要求保留 3 年并脱敏；`ai_usage_logs` 90 天后去标识化。
- 注销后额度清零、不可恢复；已购未使用权益按退款政策先退款再删除（或提示先申请退款）。
- 数据导出：`POST /api/me/export` 异步生成 JSON/CSV（学习记录、订单、权益流水），7 天有效链接；游客可直接在前端导出本地数据。
- 导出与删除都提供工单入口，7 个工作日内人工兜底。

## 2. 收费模型

### 2.1 原则

1. 基础能力永久免费，且不因不付费而破坏「引导式问答」主体验。
2. 付费点在价值之后：先让学生用上解析/报告，再展示「更多历史、更深讲解、跨设备」。
3. 不在首屏、首次启动弹付费墙；未购买可预览，预览处标注「增值功能」。
4. 价格、权益、有效期全部服务端下发；客户端只负责展示。
5. 不自动续费（本期不做代扣签约），到期前 3 天站内提醒。

### 2.2 商品与推荐组合

| code | 名称 | 价格（分） | 类型 | 有效期 | 核心权益 |
|---|---|---|---|---|---|
| `vip_month` | 会员月卡 | 1900（¥19） | 订阅 | 30 天 | 所有 AI 功能共用 21 万 token/天 + 云同步、学情报告与深度导读 |
| `vip_quarter` | 会员季卡 | 4900（¥49，约 8.6 折） | 订阅 | 90 天 | 同月卡 |
| `pack_deep_10` | 深度解析 10 次 | 990（¥9.9） | 次数包 | 12 个月 | `mistake_deep` +10 次，会员/非会员均可买 |
| `pack_ai_50` | 问答加速 50 次 | 600（¥6） | 次数包 | 12 个月 | `ai_chat` +50 次，优先用每日额度，超出后扣包 |

推荐理由：

- **月卡为主**：学习是连续行为，订阅比按次更符合使用节奏；¥19 低于一杯奶茶，决策成本低。
- **季卡做留存**：8.6 折给确定会用一个学期的用户，减少每月续费摩擦；不做年卡，避免退款与履约压力。
- **次数包做补充**：深度解析是 AI 成本最高的功能，用包承接「偶尔深挖」的免费用户，避免月卡被低频用户当成单次购买。
- **组合建议**：月卡 + 深度包；免费用户先买 10 次包体验，再转化月卡。

价格展示规则：含税价、标明有效期与「到期不自动续费」、退款与客服入口同屏可见。

### 2.3 额度规则

| 功能 | 免费 | 会员 | 次数包 |
|---|---|---|---|
| `ai_chat` AI 问答 | 20 次/天 | 共用池 21 万 token/天 | `pack_ai_50` +50 次 |
| `mistake_deep` 深度解析 | 1 次/周（标注「试用」） | 20 次/天 | `pack_deep_10` +10 次 |
| `book_guide` 书库导读 | 3 次/天 | 30 次/天 | — |
| `mistake_practice` 推题 | 3 题/天 | 不限（软上限 100） | — |

- 所有额度按自然日 00:00（Asia/Shanghai）重置；月额度按自然月（本期仅日额度，月额度留配置位）。
- 消耗优先级：**当日额度（会员 > 免费）→ 次数包**；不允许先烧次数包。
- 剩余额度实时展示在问答页顶部与「我的」；剩余 20% 时提示「今天还剩 N 次」，用尽时说明恢复时间与获取方式，不弹付费墙。
- 次数包 12 个月过期，过期前 7 天提醒；未使用可申请退款（见 2.4）。
- 服务端失败（未出首 token / 无内容）按 `QUOTA_REFUND_POLICY=no_delivery` 返还；已输出部分内容不返还。

### 2.4 退款与未成年

- **7 天无理由（未使用）**：次数包未消费、会员未使用任何增值权益，可申请退款；已使用按剩余未消费次数比例人工审核。
- 退款原路退回，1–3 个工作日到账；退款后对应权益立即失效。
- 未成年：套餐页展示年龄提示；未满 18 周岁需勾选「已取得监护人同意」（默认不勾选），单笔 ≤¥100、单日 ≤¥300、单月 ≤¥500；每次购买写 `minor_consents`；未成年退款优先处理，客服入口同屏。
- iOS：不展示价格、购买按钮与退款入口；仅保留权益说明与「恢复购买」（恢复的是已有权益，不发起支付）。

## 3. 权益矩阵

### 3.1 权益项（feature key）

`ai_chat`、`mistake_deep`、`mistake_practice`、`study_report`、`red_today`、`red_archive_7d`、`red_archive_all`、`red_topics`、`red_deep`、`red_comic`、`red_report`、`cloud_sync`、`book_guide`、`book_deep_guide`、`book_path`。

### 3.2 权限矩阵

| 权益项 | 免费 | 会员 | 次数包 | 说明 |
|---|---|---|---|---|
| AI 问答 | 20/天 | 21 万 token/天 | `pack_ai_50` | 不绑定账号也可用，本机计数 |
| 错题录入/错题本 | ✓ | ✓ | — | 本地保存；云同步另算 |
| 深度错题解析 | 1/周试用 | 20/天 | `pack_deep_10` | 试用结果带「试用」标识 |
| 个性化推题 | 3 题/天 | 不限 | — | 规则引擎，非 AI |
| 学情报告 | 简版（总数/已掌握） | 完整版 | — | 简版不调用 AI |
| 今日红色卡片 | ✓ | ✓ | — | 每日 1 张 |
| 近 7 天回看 | ✓ | ✓ | — | 日历只开近 7 天 |
| 红色历史全量 | — | ✓ | — | 8 天以前的卡片 |
| 主题合集 | — | ✓ | — | |
| 深度解读 | 1 篇/天 | 不限 | — | |
| 受控模板漫画 | — | ✓ | — | 模板生成 + 人工复核 |
| 红色学习报告 | — | ✓ | — | 半屏承载 |
| 书库浏览/详情/摘录 | ✓ | ✓ | — | 不含全文 |
| 书库 AI 导读 | 3 次/天 | 30 次/天 | — | 仅基于元数据/摘录 |
| 深度导读 | — | ✓ | — | |
| 主题书单/阅读路径 | 浏览 | 解锁完整路径 | — | |
| 笔记云同步 | — | ✓ | — | 另需正式账号 |

未购买预览：深度解析、完整报告、历史卡片、深度导读提供「第一屏预览 + 增值功能标识 + 了解会员」，不遮挡返回路径。

### 3.3 服务端校验流程

```
请求进入
  → auth（JWT + jti 未吊销）
  → featureGuard(feature)
      ① 正式/游客资格（云同步要求正式账号；支付要求正式账号）
      ② 查有效权益：entitlements(kind=monthly, status=active, now∈[valid_from, valid_to])
      ③ 查次数包：entitlements(kind=pack, feature=?, status=active, used<total, now<valid_to)
      ④ 免费额度：quotas 按日
      → 得到 access = { source: 'vip'|'pack'|'free'|'none', remaining, limit }
  → quota.reserve(requestId, feature)（原子预扣，见 §4.4）
  → 业务处理 / AI 调用
  → quota.commit() 或 quota.refund(reason)
```

- 权益判断只信服务端；客户端 `hasFeature` 仅用于隐藏入口，不作为放行依据。
- 权益变更（支付成功/退款）通过 `entitlements` + `quota_ledgers` 落库，前端下次拉取即生效。

### 3.4 扣减、返还与过期

- 预扣：`UPDATE quotas SET reserved=reserved+1 WHERE used+reserved < total`，影响 0 行即 `QUOTA_EXCEEDED`。
- 提交：`reserved-1, used+1`；流水 `reserved → committed`。
- 返还：`reserved-1`（或 `used-1` 用于已提交但无交付），流水 `refunded`，必须带原因。
- `request_id` 唯一键保证同一请求只扣一次；重试复用同一 requestId。
- 次数包过期由日任务置 `status=expired`；会员到期 `status=expired`，额度回落免费档。

## 4. 支付流程

### 4.1 下单（JSAPI）

```
小程序                      服务端                             微信支付
  │ POST /api/pay/create      │                                   │
  │ { productCode, guardianAgreed? }                              │
  │──────────────────────────>│ 校验：正式账号 / iOS / 未成年 / 限购
  │                           │ INSERT orders(created, snapshot, requestId 幂等)
  │                           │ 调 JSAPI 预下单 ──────────────────>│
  │                           │<──────────── prepay_id ───────────│
  │                           │ UPDATE orders(status=paying, prepay_id)
  │<── { orderNo, payParams } ─│
  │ wx.requestPayment(payParams)                                  │
  │                           │<────── 支付回调 /api/pay/notify ──│
  │                           │ 验签→解密→幂等→事务发放权益        │
  │ GET /api/orders/:no 轮询   │                                   │
  │──────────────────────────>│ 返回 status=fulfilled             │
```

- `payParams`：`{ timeStamp, nonceStr, package: 'prepay_id=...', signType: 'RSA', paySign }`，由服务端用商户私钥签名。
- 客户端 `requestPayment` 成功后轮询（1s×5、3s×5，共约 20s）；超时显示「支付处理中」+ 订单号 + 客服入口，**禁止重复下单**。
- 支付取消（`fail cancel`）不关单，用户可在 15 分钟内继续支付；超时由任务关单。

### 4.2 回调处理（幂等 + 事务）

1. 读取原始 body（不得先 JSON parse），用微信平台证书验签 `Wechatpay-Signature/Timestamp/Nonce/Serial`。
2. `AES-256-GCM` 解密 `resource`（APIv3 key），得到 `out_trade_no / transaction_id / trade_state / amount.total`。
3. `payment_notifies` 以 `notify_id` 唯一键插入，重复通知直接返回 SUCCESS（不重复发放）。
4. 事务：`SELECT ... FOR UPDATE` 锁订单；校验金额与 `product_snapshot` 一致；`created/paying → paid`；写 `transaction_id/paid_at`。
5. 发放：会员 `upsert entitlements(monthly, valid_to=GREATEST(valid_to, now)+days)`；次数包 `INSERT entitlements(pack, total, valid_to=now+365d)`；订单 `paid → fulfilled`。
6. 唯一键 `entitlements.order_id` 保证回调重放不会重复发放；失败回滚并返回失败，微信重试。
7. 响应：`{"code":"SUCCESS","message":"成功"}`；非 2xx 触发微信重试（最多 15 次）。

### 4.3 订单状态机

```
created ──预下单成功──> paying ──支付成功──> paid ──发放成功──> fulfilled
   │                      │                    │
   │ 15min 超时/主动取消    │ 支付失败             └──退款申请──> refunding ──> refunded
   └────────> closed <──────┘                      │
                                       退款失败 ────┘（回到 paid，需人工）
```

| 当前 | 事件 | 下一状态 | 幂等/约束 |
|---|---|---|---|
| created | 预下单成功 | paying | 记录 prepay_id |
| created/paying | 超时或用户取消 | closed | 仅未支付可关 |
| paying | 回调成功 | paid | 金额一致；transaction_id 唯一 |
| paid | 发放完成 | fulfilled | 同事务；order_id 唯一 |
| paid/fulfilled | 退款申请通过 | refunding | 7 天内、未使用 |
| refunding | 退款成功 | refunded | 权益置 revoked |
| refunding | 退款失败 | paid | 人工介入 |

### 4.4 异常处理

| 场景 | 处理 |
|---|---|
| 重复点击下单 | 客户端按钮 loading；服务端 `orders.request_id` 唯一，重复请求返回原订单 |
| 重复支付 | 同一 `out_trade_no` 不可再次支付；同商品在有效期内再次购买=续费顺延（`valid_to` 叠加），下单前明确提示 |
| 回调丢失 | 客户端轮询 + 服务端对账任务每 5 分钟查近 24h 的 `paying/paid` 订单，调微信查单补单；`paid` 未发放的补发放 |
| 掉单（支付成功无订单） | 回调按 `out_trade_no` 查订单，不存在则记录异常通知并告警，不自动发放 |
| 金额不符 | 拒绝发放、订单置 `failed`、告警，人工核对 |
| 退款回调 | 单独 `/api/pay/refund-notify`，验签解密后更新 refunds 与 entitlements |
| 对账 | 每日拉取微信对账单（或按订单查询），差异写入对账表/告警；订单号 + 交易号双比对 |
| 并发扣额度 | `UPDATE ... WHERE used+reserved < total` 条件更新，不用读后写 |
| 服务端发放失败 | 订单保持 `paid`，任务重试；不要求用户重新支付 |

### 4.5 iOS 虚拟支付

- 客户端：`utils/platform.js` 用 `wx.getDeviceInfo().platform === 'ios'` 判断；iOS 隐藏价格、购买按钮、退款入口，仅保留权益说明与「恢复购买」。
- 请求头带 `X-Client-Platform: ios|android|devtools`；服务端在 `/api/pay/create` 对 `ios` 返回 403 `IOS_BLOCKED`（即使客户端被改也无法下单）。
- 文案：「iOS 端暂不支持购买，可在微信安卓端或网页端开通会员。」不加「充值」「限时」等诱导词。

### 4.6 未成年人保护

- 首次进套餐页展示年龄提示；点击购买时若未声明成年 → 弹层勾选监护人同意（默认不勾选）+ 限额说明。
- 服务端保存 `minor_consents`（版本、时间、订单）；单笔/单日/单月限额在创建订单前校验，超限返回 403 `MINOR_LIMIT_EXCEEDED`。
- 未成年退款优先，客服入口固定在套餐页底部。

## 5. 数据库

新增/变更集中在 `server/migrations/010_account_payment.sql`；基础表见 001~009，字段以迁移为准（`docs/06` §4.1 记录了与设计稿的差异）：

```sql
-- 用户状态扩展（游客/正式/待核验/注销中/已删除）
ALTER TABLE users MODIFY status ENUM('guest','formal','pending_verify','deleting','deleted') NOT NULL DEFAULT 'guest',
  ADD COLUMN formal_at DATETIME(3) DEFAULT NULL;

-- 多设备 openid 绑定
CREATE TABLE user_openids (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  openid VARCHAR(64) NOT NULL,
  last_login_at DATETIME(3) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_openid (openid),
  KEY idx_user (user_id)
) ENGINE=InnoDB COMMENT='一个用户可绑定多个设备 openid';

-- token 可吊销
ALTER TABLE auth_tokens
  ADD COLUMN jti VARCHAR(64) DEFAULT NULL,
  ADD UNIQUE KEY uk_jti (jti);

-- 订单：补齐支付中/已发放/退款中状态与请求幂等键
ALTER TABLE orders
  MODIFY status ENUM('created','paying','paid','fulfilled','closed','refunding','refunded','failed') NOT NULL DEFAULT 'created',
  ADD COLUMN request_id VARCHAR(64) DEFAULT NULL,
  ADD UNIQUE KEY uk_request_id (request_id);

-- 权益按订单幂等
ALTER TABLE entitlements ADD UNIQUE KEY uk_order (order_id);

-- 商品种子
INSERT INTO products (code,name,kind,price_cents,currency,quota_amount,duration_days,features,sort) VALUES
 ('vip_month','会员月卡','monthly',1900,'CNY',0,30,'["all"]',10),
 ('vip_quarter','会员季卡','monthly',4900,'CNY',0,90,'["all"]',20),
 ('pack_deep_10','深度解析 10 次','pack',990,'CNY',10,365,'["mistake_deep"]',30),
 ('pack_ai_50','问答加速 50 次','pack',600,'CNY',50,365,'["ai_chat"]',40)
ON DUPLICATE KEY UPDATE name=VALUES(name), price_cents=VALUES(price_cents), features=VALUES(features);
```

额度三表沿用 `06` 的 `quotas / quota_ledgers / entitlements`；流水表 `request_id` 唯一。索引要点：`orders(openid, created_at)`、`orders(status, expire_at)`、`entitlements(openid, status, valid_to)`、`payment_notifies(notify_id)`、`refunds(refund_no)`。

## 6. 接口

统一前缀 `/api`，JSON；错误返回 `{ code, message, requestId }`，HTTP 状态语义化。

| # | 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|---|
| 1 | POST | `/auth/wx-login` | 无 | code 换 token；返回 role/profile |
| 2 | POST | `/auth/logout` | 是 | 吊销当前 jti |
| 3 | GET | `/account/me` | 是 | 脱敏资料、账号状态、年龄段 |
| 4 | POST | `/account/bind-phone` | 是 | getPhoneNumber code 绑定 |
| 5 | POST | `/account/phone/send-code` | 是 | 手动路径发短信 |
| 6 | POST | `/account/phone/verify` | 是 | 校验并绑定 |
| 7 | POST | `/account/migrate` | 是 | 游客本地数据迁移（幂等） |
| 8 | POST | `/account/delete` | 正式 | 注销申请（body 含 confirmText='注销'） |
| 9 | POST | `/account/delete/cancel` | 是 | 冷静期撤销 |
| 10 | POST | `/account/export` | 是 | 创建导出任务 |
| 11 | GET | `/products` | 无 | 商品列表；iOS 不返回价格字段 |
| 12 | GET | `/entitlements` | 是 | 当前权益 + 各 feature 可用量 |
| 13 | GET | `/quotas` | 是 | 今日剩余额度 |
| 14 | POST | `/pay/create` | 正式 | 创建订单；iOS 403；未成年校验 |
| 15 | GET | `/orders` | 是 | 订单列表（分页） |
| 16 | GET | `/orders/:orderNo` | 是 | 订单详情（轮询） |
| 17 | POST | `/pay/refund` | 正式 | 退款申请 |
| 18 | POST | `/pay/notify` | 无 | 支付回调（验签） |
| 19 | POST | `/pay/refund-notify` | 无 | 退款回调（验签） |
| 20 | POST | `/customer-service` | 是 | 客服工单 |

关键返回示例：

```json
// POST /api/pay/create
{ "orderNo": "ZX20261020153001ab12", "amountCents": 1900, "status": "paying",
  "payParams": { "timeStamp": "1760952600", "nonceStr": "…", "package": "prepay_id=wx…", "signType": "RSA", "paySign": "…" } }

// GET /api/orders/ZX...
{ "orderNo": "ZX…", "status": "fulfilled", "productName": "会员月卡", "amountCents": 1900, "paidAt": "2026-10-20T15:30:12+08:00" }
```

错误码：`AUTH_REQUIRED`、`IOS_BLOCKED`、`MINOR_CONSENT_REQUIRED`、`MINOR_LIMIT_EXCEEDED`、`QUOTA_EXCEEDED`、`PRODUCT_NOT_FOUND`、`ORDER_NOT_FOUND`、`ORDER_STATE_CONFLICT`、`PAY_AMOUNT_MISMATCH`、`PHONE_ALREADY_BOUND`、`ACCOUNT_DELETING`、`REFUND_NOT_ALLOWED`、`SMS_TOO_FREQUENT`、`SMS_CODE_INVALID`。

## 7. 代码

服务端（Node 18+ / Express / mysql2）：

```
server/
├── .env.example                     # 全部密钥占位，无真实值
├── package.json
├── migrations/010_account_payment.sql
├── src/
│   ├── index.js                     # 启动 + 优雅退出
│   ├── app.js                       # 路由装配；/pay/notify 用 raw body
│   ├── config.js                    # 环境变量校验（启动即失败优于线上才炸）
│   ├── db.js                        # 连接池 + tx(fn)
│   ├── lib/
│   │   ├── jwt.js                   # HS256 签发/校验（无第三方依赖）
│   │   ├── crypto.js                # 手机号 AES-GCM、hash、脱敏、随机单号
│   │   ├── wxpay.js                 # v3 签名/JSAPI 参数/回调验签/AES-GCM 解密/查单/退款
│   │   ├── features.js              # 权益矩阵、价格与额度配置（唯一事实源）
│   │   └── errors.js                # AppError + 错误码
│   ├── middleware/
│   │   ├── auth.js                  # Bearer 校验 + jti 吊销检查
│   │   ├── feature.js               # featureGuard / requireFormal
│   │   ├── rate-limit.js            # 令牌桶（单实例内存，生产换 Redis）
│   │   └── error.js                 # 统一错误响应
│   ├── services/
│   │   ├── wechat.js                # jscode2session / stable_token / 手机号
│   │   ├── users.js                 # 游客创建、绑定、合并
│   │   ├── quota.js                 # 预扣/提交/返还（事务 + 条件更新）
│   │   ├── entitlements.js          # 权益查询/发放/撤销
│   │   ├── orders.js                # 下单/查单/关单/发放
│   │   ├── refunds.js               # 退款申请/回调
│   │   └── deletions.js             # 注销/导出任务
│   ├── routes/                      # auth/account/products/orders/pay/me
│   └── jobs/reconcile.js            # 补单与关单对账
└── test/
    ├── features.test.js             # 矩阵与额度策略
    ├── order-state.test.js          # 状态机合法迁移
    ├── quota-policy.test.js         # 扣减优先级/返还
    └── wxpay.test.js                # 签名确定性 + 回调解密（本地生成密钥）
```

小程序端：

```
miniprogram/
├── utils/platform.js                # 平台判断（ios / android / devtools）
└── services/
    ├── account.js                   # 绑定手机号、短信兜底、导出、注销
    ├── entitlement.js               # 权益/额度查询与本地缓存（仅展示用）
    └── payment.js                   # 商品、下单、requestPayment、轮询、退款、iOS 门禁
```

约束：价格不写死在前端；`requestPayment` 只在正式账号且服务端返回 `payParams` 后调用；支付结果以服务端订单状态为准，不以 `requestPayment:ok` 为准。

## 8. 测试清单

| # | 场景 | 步骤 | 期望 |
|---|---|---|---|
| 1 | 静默登录 | 首次启动 | 不出现登录页/授权弹窗；拿到 guest token；重复启动复用 |
| 2 | 拒绝手机号授权 | 点绑定 → 拒绝 → 继续使用 | 无阻断；问答/错题功能一致；可改用手动输入 |
| 3 | 手动绑定 | 发码 → 输入 → 绑定 | 手机号脱敏；`status=formal`；旧 token 吊销 |
| 4 | 换机合并 | 新设备登录 + 同手机号绑定 | 旧数据归到同一 user；openid 进 `user_openids`；不重复计费 |
| 5 | 正常支付 | 月卡下单 → 支付 → 轮询 | 订单 `fulfilled`；权益 30 天；AI 额度变为 21 万 token/天 |
| 6 | 取消支付 | 拉起后取消 | 订单保持 `paying`；可继续支付；15 分钟后 `closed` |
| 7 | 支付失败 | 余额不足/银行失败 | 订单不发放；可重新下单；无脏权益 |
| 8 | 重复下单 | 连点两次 | 服务端 requestId 幂等；只产生一个待支付订单 |
| 9 | 回调重放 | 重发同一通知 | 返回 SUCCESS；权益只发一次 |
| 10 | 回调丢失 | 模拟未收到回调 | 对账任务/轮询补单后权益到账 |
| 11 | 金额不符 | 篡改回调金额 | 拒绝发放、告警、订单 `failed` |
| 12 | 额度并发 | 20 个并发请求抢 5 次额度 | 成功 5、失败 15；收支流水一致；无超发 |
| 13 | 失败返还 | AI 无输出 | 预扣退回；流水 `refunded`；用户额度不变 |
| 14 | iOS | iOS 打开套餐页/改包请求下单 | 前端无价格与购买入口；服务端 403 `IOS_BLOCKED` |
| 15 | 未成年 | 未勾选同意 / 超限额下单 | 403 `MINOR_CONSENT_REQUIRED` / `MINOR_LIMIT_EXCEEDED` |
| 16 | 退款 | 7 天内未使用申请退款 | 退款单成功；权益撤回；额度不再可用 |
| 17 | 注销 | 申请 → 7 天内登录 | 自动撤销注销；账号可继续用 |
| 18 | 注销到期 | 冷静期结束任务执行 | PII 删除；订单脱敏保留；额度清零 |
| 19 | 导出 | 申请导出 | 7 天有效链接；含学习记录与订单；无他人数据 |
| 20 | 越权 | 用 A 的 token 查 B 的订单 | 404/403；不泄露订单存在性 |

回归口径：`docs/09-test-acceptance.md` 专项四（付费）与本表一一对应；上线前至少跑完 1–4、5–11、14–16。

## 9. 上线检查

- [ ] `.env` 全量配置，仓库无真实密钥；商户私钥/APIv3 key 只挂载到云托管密钥管理。
- [ ] 微信支付商户平台：JSAPI 支付目录（小程序无需目录但需绑定 appid）、回调地址 HTTPS、平台证书已下载并配置路径。
- [ ] 支付回调 URL 外网可达，nginx/网关保留原始 body；限流只按 IP 放行微信回调 IP 段。
- [ ] 数据库备份与对账任务定时运行；订单/退款告警接入。
- [ ] 隐私政策、用户协议、注销与导出入口在「我的」可见；未成年提示与退款入口上线。
- [ ] 真机验证 iOS 双端拦截（改包/直连接口）。
- [ ] 价格改动只改服务端 products；客户端无需发版。
