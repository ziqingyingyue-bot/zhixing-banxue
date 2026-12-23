# 12 · 学习数据云同步与邀请归因（A2）

> 版本 v0.8.0。目标：让正式账号 + 会员可以跨设备恢复学习记录，并给邀请一个不发钱、不做多级的合规激励。
> 本机没有 MySQL，接口只做了静态校验与鉴权冒烟；实库联调与真机验收仍未执行。

## 1. 范围

| 资源 | 客户端存储 | 同步形态 | 说明 |
|---|---|---|---|
| 错题 | `zx_mistakes_v1` | 每条一记录 | 含题目、我的答案、解析、掌握度；不含图片（产品本身不收图） |
| 红色心得 | `zx_red_notes_v1` | 每条一记录 | 卡片 id + 文本 |
| 书库笔记 | `zx_book_notes_v1` | 每条一记录 | 书籍 id + 文本 |
| 书架 | `zx_bookshelf_v1` | 每条一记录 | 想读 / 在读 / 已读完 |
| 收藏 | `zx_red_favorites_v1` | 整集合 | `record_id='all'`，集合级 LWW |
| 打卡 | `zx_red_checkins_v1` | 整集合 | 同上 |

不进入同步：AI 对话内容（只在本机缓存）、答题/推题过程、日志与埋点、手机号等敏感信息。

## 2. 数据模型

`user_sync_items`：

| 列 | 说明 |
|---|---|
| openid | 归属账号 |
| resource | 六类资源之一，服务端白名单 |
| record_id | 客户端记录 id；集合类固定 `all` |
| payload JSON | 记录内容；删除时为空 |
| deleted | 软删除标记 |
| client_updated_at | 客户端修改时间，LWW 依据 |
| server_updated_at | 服务端写入时间，增量拉取游标 |

唯一键 `(openid, resource, record_id)`；索引 `(openid, server_updated_at)` 支撑增量拉取。

`invite_codes`：一人一码，`openid` 与 `code` 各自唯一。
`invite_relations`：`invitee_openid` 唯一（一人只能被邀请一次），记录双方奖励与 `reward_granted`。

## 3. 合并规则

- **记录级**：只有 `client_updated_at` 严格晚于服务端已存时间才覆盖；相同时间保留服务端，避免时钟回拨造成来回覆盖。
- **集合级**：收藏/打卡是整集合覆盖，不是并集。这是为了先跑通链路做的简化；两台设备同时改收藏会丢其中一边的并集。
- **删除**：客户端与上次快照（`zx_sync_snapshot_v1`）对比，本地消失的记录作为删除记录上传；服务端删除后，客户端下次拉取会删本地并同步更新快照。
- **上传上限**：单次 300 条、单条 payload ≤16KB、时间不得晚于服务端 5 分钟、不得早于 2020 年；非法条目返回 `rejected[index].reason`，不阻断整批。
- **拉取**：按 `server_updated_at` 升序，单页最多 500 条，客户端最多翻 5 页；游标存本机并按账号（userId）分隔。

## 4. 接口

| 方法 | 路径 | 前置 | 说明 |
|---|---|---|---|
| GET | `/api/sync/state` | 登录 + `cloud_sync` 权益 | 各资源条数、最近同步时间 |
| GET | `/api/sync/pull?since=&limit=` | 同上 | 增量拉取，返回 `items/cursor/hasMore` |
| POST | `/api/sync/push` | 同上 | `{ items: [...] }`，返回 `accepted/skipped/rejected` |
| GET | `/api/invite/me` | 登录 | 我的邀请码、直接邀请人数、奖励面额 |
| POST | `/api/invite/bind` | 登录 + 正式账号 | `{ code }`，双方各得 AI 次数包 |

统一响应 `{ ok: true, data }`；错误码：`SYNC_INVALID`、`QUOTA_EXCEEDED`（非会员）、`INVITE_INVALID`、`INVITE_SELF`、`INVITE_ALREADY_BOUND`、`FORBIDDEN`、`RATE_LIMITED`。

限频：同步 60 次/分/用户，邀请绑定 10 次/分/用户；单实例内存限频，多实例需换 Redis/网关。

## 5. 邀请规则

1. 邀请码由服务端生成，6 位、去掉 `0/O/1/I` 等易混字符；客户端不构造邀请码。
2. 被邀请人必须已绑定手机号（`users.status='formal'`）才能填写；不能填自己的码；一人只能绑定一次。
3. 邀请人必须是正式账号，否则该码不可用。
4. 双方各得 `INVITE_REWARD_QUOTA`（默认 10）次 `ai_chat` 次数包，有效期 `INVITE_REWARD_DAYS`（默认 30 天），写 `entitlements(kind='pack')`，不影响月卡。
5. 只统计直接邀请；不发佣金、不做多级、不按邀请人数返现。
6. 已知风控缺口：无法识别同一人多个账号；正式运营需叠加设备、支付、手机号维度风控。

## 6. 客户端行为

- `services/sync.js`：`collect()` 整理本地数据 → `push` → 按游标 `pull` → `apply()` 合并 → 保存游标；`syncNow()` 前检查「已连服务端 + 正式账号 + 会员」。
- `services/invite.js`：`getMine()` / `bind(code)`。
- 「我的」页新增两张卡：
  - 学习数据云同步：显示「仅保存在本机 / 绑定手机号后可用 / 会员权益 / 已同步 N 条」，会员可直接点「立即同步」。
  - 邀请同学：展示邀请码与复制、直接邀请人数、填写邀请码入口；未绑定手机号时提示前置条件。
- 不伪造成功：离线、非正式账号、非会员都会明确说明原因并给出下一步，不会先显示「已同步」。

## 7. 验收

1. 未绑定手机号点同步 → 提示需要正式账号；不绑定不影响免费功能。
2. 已绑定但非会员 → 提示云同步是会员权益并跳会员页。
3. 会员同步后，另一台设备（或清缓存后同账号）拉取 → 错题、心得、书架、笔记恢复；收藏/打卡为最后修改方覆盖。
4. 本机删除一道错题 → 再同步 → 云端删除；另一设备拉取后该题消失。
5. 邀请码复制、绑定成功 → 双方 `ai_chat` 次数包 +10，30 天有效；重复绑定、自邀、无效码分别命中对应错误。
6. `check:migrations` 通过（12 个迁移、42 张表）；`node scripts/smoke-ai.js` 对 `/api/sync/state`、`/api/invite/me` 均返回 401 字符串 code。

## 8. 已知限制

- 未接真实 MySQL，推送/拉取/合并未实库验证；迁移只做方言解析与列一致性校验。
- 未落领域表：错题、日记、书架、笔记的业务表尚未写入，当前只是快照；接入内容库后需要一次映射与回填。
- 集合级 LWW 不是并集；多端同时改收藏/打卡会丢数据。
- 同一设备切换账号时本地学习数据共享，尚未按账号隔离（云同步的游标与快照已按 userId 分隔）。
- 邀请奖励直接写 `entitlements`，没有后台可人工撤销；`reward_granted` 只做标记，尚无对账任务。
- 未在微信开发者工具/真机运行，页面交互与滚动需真机复核。

## 9. 相关文件

- 迁移：`server/migrations/012_sync_invite.sql`
- 规则：`server/src/lib/sync.js`、`server/src/lib/invite.js`
- 服务：`server/src/services/sync.js`、`server/src/services/invite.js`
- 路由：`server/src/routes/sync.routes.js`、`server/src/routes/invite.routes.js`
- 客户端：`miniprogram/services/sync.js`、`miniprogram/services/invite.js`、`miniprogram/pages/mine/*`
- 测试：`server/test/sync.test.js`（6）、`server/test/invite.test.js`（5）
