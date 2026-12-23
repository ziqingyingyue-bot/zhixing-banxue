# 11 · B6 联调与回归报告（v0.9.0）

> ⚠️ **本文是历史记录，数字已过时。** 它反映 v0.9.0 时的状态（19 页面 / 42 表 / 53 JS）。
> 当前基线为 **v0.9.7 / 21 页面 / 44 表 / 59 JS / 137→140 测试**，
> 最新数据见 `README.md` 与《行知伴学-技术文档.docx》。保留本文是为了留存当时的判断依据，请勿据此评估现状。

> 日期：2026-10-21 · 范围：B1–B5 全量回归、页面级冒烟、性能体量与上线风险
> 结论：**六批功能已全部落盘，可做比赛演示；仍不满足正式上线**（真实 DSH/微信审核/支付三类外部依赖未验证）。
> 补充（2026-11-03，A5）：MySQL 一项已解除——migrations 001~012 在 MySQL 8.4.0 实库执行通过，见第 8 节。

## 1. 自动化检查结果

| 检查 | 命令 | 结果 |
|---|---|---|
| 小程序静态自检 | `node scripts/validate.js` | ✅ 53 JS / 31 JSON / 29 WXML / 19 页面；含 require 路径解析、违禁词、`wx.request` 白名单、硬编码密钥扫描 |
| 页面生命周期冒烟 | `node scripts/smoke-pages.js` | ✅ 19/19 页面：onLoad → onShow → onUnload 无异常、无未处理 Promise |
| 书库服务冒烟 | `node scripts/smoke-library.js` | ✅ 18 项：书目筛选、书架三态、笔记、导读额度、越界问题 |
| 服务端单测 | `cd server && node test/*.test.js` | ✅ 9 个文件 48 条（features/order-state/quota-policy/wxpay/prompts/content/books/moderation/sse） |
| AI 路由守卫 | `node scripts/smoke-ai.js` | ✅ 未带 token 返回 `401 {"code":"AUTH_REQUIRED"}`，code 为字符串 |
| 服务健康 | `GET /api/health` | ✅ `{ok:true,status:"up"}`（无 MySQL 时也可启动） |

## 2. 体量

| 项 | 数值 |
|---|---|
| `miniprogram/` 全量 | 155 个文件，449 KB |
| TabBar 图标 | 10 张，23 KB（81×81 PNG） |
| `server/src/` | 203 KB |

主包未做体积告警，当前远低于 2 MB 限制；书库与日记内容快照在 `mock/`，接内容后台后应从主包移出。

## 3. 本批修复的缺陷

1. **会员页 require 路径错误**（严重）：`subpkg-mine/pages/membership/membership.js` 用 `../../services/*`，实际应为 `../../../services/*`，会导致会员页加载失败。由新增的页面冒烟发现。
2. **目录序号缺失**：书库详情与 Prompt 上下文中的目录项没有序号，已改为按位置编号。
3. **`decorate` 参数错误**：详情页误传 bookId，已改为传 book 对象。
4. **WXML 动态事件名不支持**：书单节点改为统一 `onNodeTap` + dataset，避免 `bindtap="{{...}}"` 在真机失效。
5. **空笔记未删除**：书库笔记清空后仍保留空记录，已改为空内容即删除。
6. **`AppError` code 为数组**（上一批修复延续）：响应体统一为字符串错误码。
7. **错误文案缺 `AUTH_REQUIRED` 等映射**：对话页补全服务端错误码。
8. **新增本机埋点**：`services/track.js` 记录启动、发送/完成/失败、离线、JS 错误与未处理 Promise（仅本机环形缓冲 200 条，不含题干/手机号），用于演示后定位问题。
9. **WXSS 通配符选择器导致整包白屏**（严重，真机/工具发现）：`components/kp-trace/index.wxss` 与 `subpkg-mistake/pages/practice/practice.wxss` 使用了 `> *`，devtools 的 `wcsc` 直接编译失败，表现为所有页面白屏。已改为子元素 class，并在 `validate.js` 增加通配符选择器检查；同时用 devtools 自带 `wcsc.exe` 对全部 31 个 wxss 复编译确认 0 失败。
10. **自定义组件属性名未转 kebab-case**：`zx-empty` 的 `sealText` 在 WXML 中应写 `seal-text`，原写法被静默忽略（印章文字不显示），已在 9 处修正。

## 4. 仍需在微信开发者工具/真机完成（本环境无法启动该工具）

每条按「操作 → 预期」执行，失败时记录机型与基础库版本。

1. 冷启动：3 秒内出现问答输入区，无登录页、无授权弹窗。
2. 发送一道题：阶段标签变化 → 流式文字 → 光标消失；中途「停止」保留已生成内容。
3. 飞行模式发送：出现离线提示，不发起请求；恢复网络后可重试。
4. 错题：录入文字题 → 解析骨架 → 分步解析；掌握度改「还没懂」后进入微复习。
5. 日记：今日卡打卡出现印章动画；日历近 7 天可看、更早锁定；卡片问答用满 3 次后弹会员说明。
6. 书库：加入书架 → 我的书库状态变化；导读越界问题回「资料未提及」；免费 5 次用尽后弹会员说明。
7. 我的：拒绝手机号授权后自动打开手动输入；开发验证码可绑定；停服务端后免费功能仍可用。
8. 会员页：商品默认不选中；模拟支付成功 → 订单「已生效」；退款后权益收回。
9. iOS 分支：开发者工具切换 iOS → 会员页无价格与支付按钮，仅说明。
10. 未成年：勾选未满 18 岁后，监护人信息不完整时不可支付。
11. 注销：申请后显示冷静期与删除日期，可撤销。
12. 协议页：四个 tab 可切换；「我的」入口可进入；无 web-view。
13. 键盘与安全区：问答输入条、详情页底部双按钮、会员页支付条在小屏/全面屏不遮挡。
14. 长列表：错题 50 条、日记 30 天、书库滚动无掉帧与回弹抖动。

## 5. 上线前 P0（与 docs/10 一致）

1. ~~在 MySQL 8 上执行 migrations 001~012（静态校验已通过，本机无数据库），完成实库联调。~~ **已完成（A5，2026-11-03）**：MySQL 8.4.0 实库 42 表 / 436 列，端到端冒烟 15 项通过，见 `docs/14-local-database.md`。
2. 真实 DSH：拿到文档与 Key，跑通 `AI_MOCK=0` 的流式、超时、断流结算。
3. 真实微信审核：`MODERATION_PROVIDER=wechat` + 真实 AppID，验证通过/拦截两条用例。
4. 企业主体、商户号、API v3 证书：真实支付、回调验签、退款、对账。
5. 内容后台与审核留痕：替换卡片/书籍快照，补 `content_reviews` 写入与下架字段。
6. 可观测性外接：进程内指标/熔断/巡检已实现（docs/13），仍需接云监控聚合多实例指标、配置 `ALERT_WEBHOOK_URL` 与值班升级。
7. 隐私指引与合规材料：微信后台「用户隐私保护指引」、未成年人保护说明、AI 标识核对。

## 6. 演示脚本（3 分钟）

1. 首屏问答：发「这道二次函数题我不会做」→ 引导式流式 → 点「停止」。
2. 错题：录入一道文字题 → 解析 → 掌握度自评 → 推题/微复习。
3. 日记：今日卡 → 打卡 → 卡片问答 → 会员深度解读（锁态）。
4. 书库：书目 → 摘录与来源 → 导读越界提问 → 我的书库。
5. 账号与付费：拒绝授权 → 手动绑定 → 模拟支付 → 退款；最后展示 iOS 隐藏支付。

## 7. 本机复跑命令

```bash
# 小程序侧
node scripts/validate.js
node scripts/smoke-pages.js
node scripts/smoke-library.js

# 服务端
cd server
node test/features.test.js
node test/order-state.test.js
node test/quota-policy.test.js
node test/wxpay.test.js
node test/prompts.test.js
node test/content.test.js
node test/books.test.js
node test/moderation.test.js
node test/sse.test.js
```

> 说明：`node --test` 在本机沙箱会因 `spawn EPERM` 失败，因此逐个文件执行；结果等价。

## 8. 补充：A5 实库接入（2026-11-03）

MySQL 从「无实库」变为「可复验的实库」，同时暴露并修复 5 个静态校验与单测都覆盖不到的缺陷。

### 8.1 实库结果

| 项 | 结果 |
| --- | --- |
| 实例 | portable MySQL 8.4.0，`127.0.0.1:3306`，`utf8mb4 / utf8mb4_0900_ai_ci`，`+08:00` |
| 迁移 | 001~012 全部 `ok` |
| 表 / 列 | 42 张表 / 436 列，全部 utf8mb4，中文注释无乱码 |
| 种子数据 | products 4 条（迁移 003 自带） |
| 探针 | `/api/ready` 由 503 变为 200（`db: up`） |
| 端到端冒烟 | `scripts/smoke-db.js` 15 项全 PASS |

### 8.2 实库暴露并已修复的缺陷

1. **`users.trial_ends_at` 不存在**（严重）：`USER_FIELDS` 引用了迁移从未创建的列，`POST /api/auth/login` 直接 500，登录链路完全不可用。已在 `services/users.js` 删除该死引用。
2. **短信验证码永远不匹配**（严重）：发码用随机 6 位写 hash，却把固定 `devCode` 返回给客户端，开发环境绑定手机号必然 `SMS_CODE_INVALID`。mock 通道改用 `SMS_DEV_CODE`。
3. **手机号加密/哈希少传参数**（严重）：`encryptPhone/decryptPhone/hashPhone` 声明了 `key`/`salt` 形参，但 6 处调用点全部没传，`createCipheriv` 收到 `undefined` 抛错；`PHONE_HASH_SALT` 配置被忽略，哈希实际用 `undefined` 当盐。已在 `lib/crypto.js` 兜底取 config，显式传参优先。
4. **`FOR UPDATE LIMIT 1` 语法错误**（严重）：MySQL 要求 `LIMIT ... FOR UPDATE`，4 处写反，导致支付回调、退款、额度结算、额度返还全部 500。
5. **`/api/pay/mock-pay` 读不到 body**（中）：`/api/pay` 挂在 `express.json()` 之前（回调需 raw body），该路由没有自带解析器，`req.body` 为 undefined。已单独挂 `express.json()`。

### 8.3 新增的工程能力

- `npm run db init|start|stop|status|migrate|check`：本地实例一条命令管理（`scripts/db.ps1`）。
- `npm run check:db`：实库校验，与 `check:migrations` 共用 `scripts/expected-schema.js` 的表/列清单。
- `scripts/smoke-db.js`：端到端冒烟，可重复执行。
- `server/package.json` 的 `test` 脚本由 `node --test test/`（Node 24+ 会当成模块路径而失败）改为 `node --test`。

### 8.4 仍未覆盖

- 真实 DSH 流式、微信 `msgSecCheck`、真实微信支付与回调验签仍未联网验证。
- 云端迁移执行、多实例并发、数据库故障切换未验证。
