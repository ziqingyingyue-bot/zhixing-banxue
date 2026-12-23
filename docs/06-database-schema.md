# 06 · 数据库表设计 v1.0

> MySQL 8.0 / InnoDB / utf8mb4。金额一律「分」；时间 DATETIME(3)；主键 BIGINT UNSIGNED AUTO_INCREMENT。
> 命名：`snake_case`；外键不建约束（应用层维护），但必须有索引；软删除用 `deleted_at`。
> 分两档：**P0** 首版必须；**P1** 上线前补齐。
> 本文 31 张业务表为设计底稿；**实际建表以 `server/migrations/001~012` 为准（共 42 张表）**。红色模块 5 张内容表与 3 张表增量并入 `007_red_cards.sql` / `008_library.sql`；账号支付 7 张表与 `users`/`auth_tokens` 增量在 `010_account_payment.sql`；AI 日志在 `011_ai.sql`；云同步与邀请在 `012_sync_invite.sql`。字段与代码出现偏差时以迁移为准，差异见 §4.1。
> **实库验证（2026-11-03）**：001~012 已在 MySQL 8.4.0 执行，42 张表 / 436 列全部建成，字符集 `utf8mb4_0900_ai_ci`，时区 `+08:00`；复验命令 `cd server && npm run check:db`。接入方式与实库暴露的缺陷见 `docs/14-local-database.md`。

## 1. 设计原则

1. **游客即用户**：openid 是唯一自然人标识，正式账号只是状态升级，不另建表。
2. **原文不落 AI 日志**：`ai_usage_logs` 只存 hash 与长度，不存题干、对话原文。
3. **额度可对账**：`quotas` 是快照，`quota_ledgers` 是流水，任何一次扣减/返还可回溯。
4. **内容可溯源**：卡片与书必须有 `source_*` 与 `verified_at`，未核验不得发布。
5. **订单不可变**：`orders.product_snapshot` 存下单时快照，商品改价不影响历史订单。
6. **AI 产出留痕**：`chat_messages.ai_generated`、`daily_cards.verifier` 支撑合规审计。
7. **删除可恢复**：软删除 + `account_deletions` 冷静期，到期物理删除。

## 2. 关系概览

```
users 1─n auth_tokens / chat_sessions / mistakes / orders / entitlements / quotas(逻辑)
chat_sessions 1─n chat_messages
mistakes 1─n review_cards；mistakes n─n knowledge_points（JSON 存 id，逻辑关联）
orders 1─n payment_notifies / refunds；orders 1─1 entitlements（发放）
daily_cards 1─n card_interactions / card_notes / checkins
red_books 1─n book_toc / book_excerpts / bookshelf / book_notes
booklists n─n red_books（booklist_items）
users 1─n learning_reports / feedbacks
```

## 3. 表清单

| # | 表 | 分组 | 档 | 用途 |
|---|---|---|---|---|
| 1 | users | 身份 | P0 | 用户（游客/正式） |
| 2 | auth_tokens | 身份 | P0 | token 指纹与吊销 |
| 3 | account_deletions | 身份 | P0 | 注销申请与冷静期 |
| 4 | data_export_jobs | 身份 | P1 | 学习记录/订单导出 |
| 5 | quotas | 额度 | P0 | 额度快照 |
| 6 | quota_ledgers | 额度 | P0 | 扣减流水（幂等） |
| 7 | entitlements | 权益 | P0 | 会员/次数包 |
| 8 | products | 交易 | P0 | 商品定义 |
| 9 | orders | 交易 | P0 | 订单 |
| 10 | payment_notifies | 交易 | P0 | 支付回调去重 |
| 11 | refunds | 交易 | P1 | 退款 |
| 12 | chat_sessions | AI | P0 | 会话 |
| 13 | chat_messages | AI | P0 | 消息 |
| 14 | ai_usage_logs | AI | P0 | 用量与审计 |
| 15 | mistakes | 错题 | P0 | 错题本 |
| 16 | knowledge_points | 错题 | P1 | 知识点树 |
| 17 | review_cards | 错题 | P0 | 微复习计划 |
| 18 | practice_sets | 错题 | P1 | 推题记录 |
| 19 | daily_cards | 日记 | P0 | 每日卡片 |
| 20 | card_notes | 日记 | P0 | 心得 |
| 21 | card_interactions | 日记 | P0 | 收藏/问答记录 |
| 22 | checkins | 日记 | P0 | 打卡 |
| 23 | red_books | 书库 | P0 | 书目 |
| 24 | book_toc | 书库 | P1 | 目录 |
| 25 | book_excerpts | 书库 | P0 | 摘录 |
| 26 | booklists | 书库 | P1 | 书单/路径 |
| 27 | booklist_items | 书库 | P1 | 书单条目 |
| 28 | bookshelf | 书库 | P0 | 我的书库 |
| 29 | book_notes | 书库 | P1 | 书库笔记 |
| 30 | learning_reports | 报告 | P1 | 学情报告 |
| 31 | feedbacks | 运营 | P0 | 反馈 |

## 4. DDL

### A. 身份与账号

```sql
CREATE TABLE users (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid        VARCHAR(64)  NOT NULL COMMENT '微信 openid（静默获取）',
  unionid       VARCHAR(64)  DEFAULT NULL,
  nickname      VARCHAR(64)  DEFAULT NULL,
  avatar_url    VARCHAR(512) DEFAULT NULL,
  phone_enc     VARBINARY(255) DEFAULT NULL COMMENT '加密手机号，解密需审计',
  phone_hash    CHAR(64)     DEFAULT NULL COMMENT '用于唯一性',
  status        ENUM('guest','pending_verify','formal','deleting','deleted') NOT NULL DEFAULT 'guest' COMMENT 'migration 010 扩展：pending_verify=已填手机号待验证，deleting=注销冷静期',
  age_band      ENUM('unknown','under14','14to18','adult') NOT NULL DEFAULT 'unknown',
  grade         VARCHAR(16)  DEFAULT NULL COMMENT '初一/高一…',
  subject_focus VARCHAR(32)  NOT NULL DEFAULT 'math',
  last_active_at DATETIME(3) DEFAULT NULL,
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at    DATETIME(3)  DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_openid (openid),
  UNIQUE KEY uk_phone_hash (phone_hash),
  KEY idx_status_active (status, last_active_at)
) ENGINE=InnoDB COMMENT='用户：游客与正式共用';

CREATE TABLE auth_tokens (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_hash CHAR(64)  NOT NULL COMMENT 'sha256(token)',
  openid     VARCHAR(64) NOT NULL,
  device_id  VARCHAR(64) DEFAULT NULL,
  ip         VARCHAR(45) DEFAULT NULL,
  kind       ENUM('guest','user') NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_token_hash (token_hash),
  KEY idx_openid (openid, expires_at)
) ENGINE=InnoDB COMMENT='会话 token，支持吊销与设备管理';

CREATE TABLE account_deletions (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid        VARCHAR(64) NOT NULL,
  reason        VARCHAR(255) DEFAULT NULL,
  status        ENUM('requested','cooling','executed','cancelled') NOT NULL DEFAULT 'requested',
  execute_after DATETIME(3) NOT NULL COMMENT '冷静期结束时间',
  executed_at   DATETIME(3) DEFAULT NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_openid (openid, status),
  KEY idx_due (status, execute_after)
) ENGINE=InnoDB COMMENT='注销申请，冷静期内可撤销';

CREATE TABLE data_export_jobs (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid      VARCHAR(64) NOT NULL,
  scope       ENUM('records','orders','all') NOT NULL DEFAULT 'all',
  status      ENUM('pending','running','ready','failed','expired') NOT NULL DEFAULT 'pending',
  file_url    VARCHAR(512) DEFAULT NULL,
  expires_at  DATETIME(3) DEFAULT NULL,
  error_msg   VARCHAR(255) DEFAULT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_openid (openid, created_at)
) ENGINE=InnoDB COMMENT='数据导出任务，文件 7 天过期';
```

### B. 额度与权益

```sql
CREATE TABLE quotas (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  subject_type ENUM('openid','device','ip') NOT NULL,
  subject_id   VARCHAR(64) NOT NULL,
  feature      VARCHAR(32) NOT NULL DEFAULT 'chat',
  period       ENUM('day','month') NOT NULL,
  period_key   VARCHAR(16) NOT NULL COMMENT '2026-10-20 / 2026-10',
  total        INT NOT NULL DEFAULT 0,
  used         INT NOT NULL DEFAULT 0,
  reserved     INT NOT NULL DEFAULT 0 COMMENT '预扣未结算',
  reset_at     DATETIME(3) DEFAULT NULL,
  updated_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_subject (subject_type, subject_id, feature, period, period_key)
) ENGINE=InnoDB COMMENT='额度快照；游客与正式分开计';

CREATE TABLE quota_ledgers (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id VARCHAR(64) NOT NULL,
  openid     VARCHAR(64) NOT NULL,
  scenario   VARCHAR(16) NOT NULL COMMENT 'qa/mistake/card/book/report/image',
  cost       INT NOT NULL DEFAULT 1,
  status     ENUM('reserved','committed','refunded') NOT NULL,
  tokens_in  INT NOT NULL DEFAULT 0,
  tokens_out INT NOT NULL DEFAULT 0,
  latency_ms INT NOT NULL DEFAULT 0,
  error_code VARCHAR(48) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_request (request_id) COMMENT '幂等：一次请求只扣一次',
  KEY idx_openid_time (openid, created_at),
  KEY idx_scenario_day (scenario, created_at)
) ENGINE=InnoDB COMMENT='额度流水，可对账';

CREATE TABLE entitlements (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid     VARCHAR(64) NOT NULL,
  order_id   BIGINT UNSIGNED DEFAULT NULL,
  product_id BIGINT UNSIGNED DEFAULT NULL,
  kind       ENUM('monthly','pack') NOT NULL,
  feature    VARCHAR(32) NOT NULL DEFAULT 'all',
  total      INT NOT NULL DEFAULT 0 COMMENT '次数包总量；月卡为 0 表示不限次',
  used       INT NOT NULL DEFAULT 0,
  valid_from DATETIME(3) NOT NULL,
  valid_to   DATETIME(3) NOT NULL,
  status     ENUM('active','expired','revoked') NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_openid (openid, status, valid_to)
) ENGINE=InnoDB COMMENT='权益：会员月卡 / 解析次数包';
```

### C. 商品与交易

```sql
CREATE TABLE products (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code        VARCHAR(32) NOT NULL,
  name        VARCHAR(64) NOT NULL,
  kind        ENUM('monthly','pack') NOT NULL,
  price_cents INT NOT NULL,
  currency    CHAR(3) NOT NULL DEFAULT 'CNY',
  quota_amount INT NOT NULL DEFAULT 0 COMMENT '次数包数量',
  duration_days INT NOT NULL DEFAULT 0 COMMENT '月卡天数',
  features    JSON DEFAULT NULL,
  status      TINYINT NOT NULL DEFAULT 1,
  sort        INT NOT NULL DEFAULT 0,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_code (code)
) ENGINE=InnoDB COMMENT='商品定义，价格以分计';

CREATE TABLE orders (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_no         VARCHAR(32) NOT NULL,
  openid           VARCHAR(64) NOT NULL,
  product_id       BIGINT UNSIGNED NOT NULL,
  product_snapshot JSON NOT NULL COMMENT '下单时快照',
  amount_cents     INT NOT NULL,
  currency         CHAR(3) NOT NULL DEFAULT 'CNY',
  status           ENUM('created','paying','paid','fulfilled','refunding','refunded','closed','failed') NOT NULL DEFAULT 'created' COMMENT 'migration 010 扩展；fulfilled=权益已发放',
  channel          ENUM('wechat','ios_blocked') NOT NULL DEFAULT 'wechat',
  prepay_id        VARCHAR(64) DEFAULT NULL,
  transaction_id   VARCHAR(64) DEFAULT NULL COMMENT '微信支付单号，唯一',
  paid_at          DATETIME(3) DEFAULT NULL,
  expire_at        DATETIME(3) DEFAULT NULL,
  client_ip        VARCHAR(45) DEFAULT NULL,
  created_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_order_no (order_no),
  UNIQUE KEY uk_transaction (transaction_id),
  KEY idx_openid (openid, created_at),
  KEY idx_status (status, expire_at)
) ENGINE=InnoDB COMMENT='订单；iOS 渠道置 ios_blocked 不发起支付';

CREATE TABLE payment_notifies (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  notify_id    VARCHAR(64) NOT NULL COMMENT '平台通知唯一 id',
  source       VARCHAR(16) NOT NULL DEFAULT 'wechat',
  event_type   VARCHAR(32) DEFAULT NULL,
  order_no     VARCHAR(32) DEFAULT NULL,
  raw_hash     CHAR(64) NOT NULL COMMENT '原文 hash，不存原文',
  payload      JSON DEFAULT NULL COMMENT '脱敏后关键字段',
  verified     TINYINT NOT NULL DEFAULT 0,
  processed    TINYINT NOT NULL DEFAULT 0,
  received_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  processed_at DATETIME(3) DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_notify (notify_id),
  KEY idx_order (order_no)
) ENGINE=InnoDB COMMENT='回调去重与审计，防重放';

CREATE TABLE refunds (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  refund_no     VARCHAR(32) NOT NULL,
  order_no      VARCHAR(32) NOT NULL,
  openid        VARCHAR(64) NOT NULL,
  amount_cents  INT NOT NULL,
  reason        VARCHAR(128) DEFAULT NULL,
  status        ENUM('applied','approved','processing','success','failed') NOT NULL DEFAULT 'applied',
  transaction_id VARCHAR(64) DEFAULT NULL,
  operator      VARCHAR(64) DEFAULT NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_refund_no (refund_no),
  KEY idx_order (order_no)
) ENGINE=InnoDB COMMENT='退款单';
```

### D. AI 会话与日志

```sql
CREATE TABLE chat_sessions (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid      VARCHAR(64) NOT NULL,
  scenario    VARCHAR(16) NOT NULL DEFAULT 'qa',
  title       VARCHAR(64) DEFAULT NULL,
  summary     TEXT DEFAULT NULL COMMENT '裁剪后的历史摘要',
  msg_count   INT NOT NULL DEFAULT 0,
  status      ENUM('active','archived','deleted') NOT NULL DEFAULT 'active',
  last_msg_at DATETIME(3) DEFAULT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_openid (openid, last_msg_at)
) ENGINE=InnoDB COMMENT='会话；首页历史抽屉数据源';

CREATE TABLE chat_messages (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_id   BIGINT UNSIGNED NOT NULL,
  openid       VARCHAR(64) NOT NULL,
  role         ENUM('user','assistant','system') NOT NULL,
  content      MEDIUMTEXT NOT NULL,
  phase        VARCHAR(16) DEFAULT NULL COMMENT 'analyze/explain/check',
  ai_generated TINYINT NOT NULL DEFAULT 0,
  tokens_in    INT NOT NULL DEFAULT 0,
  tokens_out   INT NOT NULL DEFAULT 0,
  request_id   VARCHAR(64) DEFAULT NULL,
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_session (session_id, id),
  KEY idx_request (request_id)
) ENGINE=InnoDB COMMENT='对话消息；用户可删，180 天后归档';

CREATE TABLE ai_usage_logs (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid      VARCHAR(64) NOT NULL,
  request_id  VARCHAR(64) NOT NULL,
  scenario    VARCHAR(16) NOT NULL,
  model       VARCHAR(64) DEFAULT NULL,
  tokens_in   INT NOT NULL DEFAULT 0,
  tokens_out  INT NOT NULL DEFAULT 0,
  latency_ms  INT NOT NULL DEFAULT 0,
  status      ENUM('ok','error','blocked','fallback') NOT NULL,
  error_code  VARCHAR(48) DEFAULT NULL,
  quota_cost  INT NOT NULL DEFAULT 1,
  input_hash  CHAR(64) DEFAULT NULL COMMENT 'sha256(用户输入)，不存原文',
  input_len   INT DEFAULT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_request (request_id),
  KEY idx_openid_time (openid, created_at),
  KEY idx_day (created_at),
  KEY idx_scenario (scenario, status)
) ENGINE=InnoDB COMMENT='AI 用量审计；90 天归档';
```

### E. 错题与复习

```sql
CREATE TABLE mistakes (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid        VARCHAR(64) NOT NULL,
  subject       VARCHAR(16) NOT NULL DEFAULT 'math',
  grade         VARCHAR(16) DEFAULT NULL,
  source        ENUM('manual','paste') NOT NULL DEFAULT 'manual',
  stem          MEDIUMTEXT NOT NULL,
  options       JSON DEFAULT NULL,
  type          ENUM('choice','multi','judge','fill','short') NOT NULL DEFAULT 'choice',
  user_answer   TEXT DEFAULT NULL,
  correct_answer TEXT DEFAULT NULL,
  analysis      JSON DEFAULT NULL COMMENT '知识点/错因/分步讲解/自检',
  kp_ids        JSON DEFAULT NULL COMMENT '知识点 id 数组',
  difficulty    TINYINT NOT NULL DEFAULT 0,
  mastery       DECIMAL(3,2) NOT NULL DEFAULT 0.00,
  status        ENUM('analyzing','done','failed') NOT NULL DEFAULT 'done',
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at    DATETIME(3) DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_openid (openid, created_at),
  KEY idx_status (openid, status)
) ENGINE=InnoDB COMMENT='错题；仅手动/粘贴文本，无图片字段';

CREATE TABLE knowledge_points (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  subject    VARCHAR(16) NOT NULL,
  grade      VARCHAR(16) DEFAULT NULL,
  name       VARCHAR(64) NOT NULL,
  parent_id  BIGINT UNSIGNED DEFAULT NULL,
  path       VARCHAR(255) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_name (subject, grade, name),
  KEY idx_parent (parent_id)
) ENGINE=InnoDB COMMENT='知识点树，用于溯源与前置诊断';

CREATE TABLE review_cards (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid        VARCHAR(64) NOT NULL,
  mistake_id    BIGINT UNSIGNED NOT NULL,
  due_at        DATETIME(3) NOT NULL,
  interval_days INT NOT NULL DEFAULT 1,
  ease          DECIMAL(4,2) NOT NULL DEFAULT 2.50,
  reps          INT NOT NULL DEFAULT 0,
  lapses        INT NOT NULL DEFAULT 0,
  last_review_at DATETIME(3) DEFAULT NULL,
  status        ENUM('active','mastered','paused') NOT NULL DEFAULT 'active',
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_due (openid, status, due_at),
  KEY idx_mistake (mistake_id)
) ENGINE=InnoDB COMMENT='微复习计划（SM-2 简化）';

CREATE TABLE practice_sets (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid      VARCHAR(64) NOT NULL,
  rule_params JSON DEFAULT NULL COMMENT '推题所依据的薄弱点与参数',
  items       JSON NOT NULL COMMENT '题目与作答',
  total       INT NOT NULL DEFAULT 0,
  correct     INT NOT NULL DEFAULT 0,
  status      ENUM('doing','done') NOT NULL DEFAULT 'doing',
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  finished_at DATETIME(3) DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_openid (openid, created_at)
) ENGINE=InnoDB COMMENT='个性化推题记录，规则引擎为主';
```

### F. 红色日记

```sql
CREATE TABLE daily_cards (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  card_date    DATE NOT NULL,
  title        VARCHAR(64) NOT NULL,
  summary      VARCHAR(255) DEFAULT NULL,
  body         TEXT NOT NULL,
  period       VARCHAR(32) DEFAULT NULL,
  tags         JSON DEFAULT NULL,
  image_template ENUM('t1','t2','t3') NOT NULL DEFAULT 't1',
  accent       ENUM('red','gold','ink') NOT NULL DEFAULT 'red',
  source_name  VARCHAR(128) NOT NULL COMMENT '来源：书名/档案/展馆',
  source_url   VARCHAR(512) DEFAULT NULL,
  source_note  VARCHAR(255) DEFAULT NULL,
  verifier     VARCHAR(64) DEFAULT NULL COMMENT '人工复核人',
  verified_at  DATETIME(3) DEFAULT NULL,
  status       ENUM('draft','reviewed','published','archived') NOT NULL DEFAULT 'draft',
  published_at DATETIME(3) DEFAULT NULL,
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_date (card_date),
  KEY idx_status (status, published_at)
) ENGINE=InnoDB COMMENT='每日卡片；未核验不得发布';

CREATE TABLE card_notes (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  card_id    BIGINT UNSIGNED NOT NULL,
  openid     VARCHAR(64) NOT NULL,
  content    TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_openid (openid, created_at),
  KEY idx_card (card_id)
) ENGINE=InnoDB COMMENT='红色心得';

CREATE TABLE card_interactions (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  card_id    BIGINT UNSIGNED NOT NULL,
  openid     VARCHAR(64) NOT NULL,
  action     ENUM('favorite','qa','share') NOT NULL,
  request_id VARCHAR(64) DEFAULT NULL COMMENT 'AI 小问答关联',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_openid (openid, created_at),
  KEY idx_card (card_id, action)
) ENGINE=InnoDB COMMENT='收藏/问答/分享行为';

CREATE TABLE checkins (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid       VARCHAR(64) NOT NULL,
  card_id      BIGINT UNSIGNED NOT NULL,
  checkin_date DATE NOT NULL,
  streak       INT NOT NULL DEFAULT 1,
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_openid_date (openid, checkin_date),
  KEY idx_openid (openid, checkin_date)
) ENGINE=InnoDB COMMENT='打卡，断签连续天数不清零（仅显示当前值）';
```

### G. 红色书库

```sql
CREATE TABLE red_books (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title       VARCHAR(128) NOT NULL,
  author      VARCHAR(64) DEFAULT NULL,
  publisher   VARCHAR(128) DEFAULT NULL,
  publish_year SMALLINT DEFAULT NULL,
  category    VARCHAR(32) DEFAULT NULL,
  theme_tags  JSON DEFAULT NULL,
  intro       TEXT DEFAULT NULL,
  cover_url   VARCHAR(512) DEFAULT NULL,
  source_name VARCHAR(128) NOT NULL,
  source_url  VARCHAR(512) DEFAULT NULL,
  source_note VARCHAR(255) DEFAULT NULL,
  verifier    VARCHAR(64) DEFAULT NULL,
  verified_at DATETIME(3) DEFAULT NULL,
  status      ENUM('draft','reviewed','published','archived') NOT NULL DEFAULT 'draft',
  sort        INT NOT NULL DEFAULT 0,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_category (category, status),
  KEY idx_status (status, sort)
) ENGINE=InnoDB COMMENT='书目：无全文、无音频字段';

CREATE TABLE book_toc (
  id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  book_id   BIGINT UNSIGNED NOT NULL,
  parent_id BIGINT UNSIGNED DEFAULT NULL,
  title     VARCHAR(128) NOT NULL,
  level     TINYINT NOT NULL DEFAULT 1,
  sort      INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_book (book_id, sort)
) ENGINE=InnoDB COMMENT='目录，仅标题层级，无正文';

CREATE TABLE book_excerpts (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  book_id    BIGINT UNSIGNED NOT NULL,
  toc_id     BIGINT UNSIGNED DEFAULT NULL,
  content    TEXT NOT NULL COMMENT '≤300 字',
  page_ref   VARCHAR(32) DEFAULT NULL,
  verified   TINYINT NOT NULL DEFAULT 0,
  sort       INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_book (book_id, sort)
) ENGINE=InnoDB COMMENT='摘录，导读的唯一正文依据';

CREATE TABLE booklists (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title       VARCHAR(64) NOT NULL,
  theme       VARCHAR(32) DEFAULT NULL,
  description VARCHAR(255) DEFAULT NULL,
  cover_url   VARCHAR(512) DEFAULT NULL,
  kind        ENUM('list','path') NOT NULL DEFAULT 'list',
  status      ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
  sort        INT NOT NULL DEFAULT 0,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_status (status, sort)
) ENGINE=InnoDB COMMENT='主题书单 / 阅读路径';

CREATE TABLE booklist_items (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  booklist_id BIGINT UNSIGNED NOT NULL,
  book_id     BIGINT UNSIGNED NOT NULL,
  sort        INT NOT NULL DEFAULT 0,
  step        TINYINT DEFAULT NULL COMMENT '阅读路径的第几步',
  PRIMARY KEY (id),
  UNIQUE KEY uk_item (booklist_id, book_id),
  KEY idx_book (book_id)
) ENGINE=InnoDB COMMENT='书单条目';

CREATE TABLE bookshelf (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid     VARCHAR(64) NOT NULL,
  book_id    BIGINT UNSIGNED NOT NULL,
  status     ENUM('unread','reading','finished') NOT NULL DEFAULT 'unread',
  progress   TINYINT NOT NULL DEFAULT 0 COMMENT '自评进度 0-100',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_openid_book (openid, book_id),
  KEY idx_openid (openid, status)
) ENGINE=InnoDB COMMENT='我的书库';

CREATE TABLE book_notes (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid     VARCHAR(64) NOT NULL,
  book_id    BIGINT UNSIGNED NOT NULL,
  content    TEXT NOT NULL,
  page_ref   VARCHAR(32) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_openid (openid, created_at),
  KEY idx_book (book_id)
) ENGINE=InnoDB COMMENT='书库笔记';
```

### H. 学习报告

```sql
CREATE TABLE learning_reports (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid      VARCHAR(64) NOT NULL,
  period      ENUM('week','month') NOT NULL,
  period_key  VARCHAR(16) NOT NULL COMMENT '2026-W43 / 2026-10',
  stats       JSON NOT NULL COMMENT '题量/正确率/薄弱点/连续打卡',
  ai_summary  TEXT DEFAULT NULL,
  confidence  TINYINT DEFAULT NULL,
  generated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_openid_period (openid, period, period_key),
  KEY idx_openid (openid, generated_at)
) ENGINE=InnoDB COMMENT='报告；数字来自统计，AI 只写总结';
```

### I. 运营支撑

```sql
CREATE TABLE feedbacks (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid     VARCHAR(64) DEFAULT NULL,
  type       ENUM('bug','content','payment','other') NOT NULL DEFAULT 'other',
  content    TEXT NOT NULL,
  contact    VARCHAR(64) DEFAULT NULL,
  status     ENUM('open','processing','closed') NOT NULL DEFAULT 'open',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_status (status, created_at)
) ENGINE=InnoDB COMMENT='反馈与客服工单';
```

## 4.1 迁移与代码字段差异（实际执行以迁移为准）

| 迁移 | 内容 |
|---|---|
| 001_identity.sql | users、auth_tokens（不含 jti / formal_at / deleted_at，由 010 追加） |
| 002_quota_entitlement.sql | quotas、quota_ledgers、entitlements |
| 003_products.sql | products（含 description/kind/feature/quota_amount/duration_days/badge/sort_order） |
| 004_orders.sql | orders（含 client_platform/request_id/fulfilled_at/closed_at 与 uk_request） |
| 005_ai.sql | chat_sessions、chat_messages |
| 006_mistakes.sql | knowledge_points、mistakes、review_cards、practice_sets |
| 007_red_cards.sql | content_sources、content_reviews、card_topics、card_topic_items、daily_cards、card_comics、card_notes、card_interactions、checkins |
| 008_library.sql | red_books、book_toc、book_excerpts、booklists、booklist_items、bookshelf、book_notes |
| 009_reports.sql | learning_reports、feedbacks |
| 010_account_payment.sql | 7 张账号支付表 + users/auth_tokens 扩展 + 商品种子 |
| 011_ai.sql | ai_usage_logs |
| 012_sync_invite.sql | user_sync_items、invite_codes、invite_relations |

> 实库核对（2026-11-03）：`users` 表**没有** `trial_ends_at` 列。`services/users.js` 曾把它写进 SELECT 字段清单，导致登录 500，已删除该引用（试用能力由 `features.js` 的按功能 `trial` 位实现，不是用户级字段）。若后续要做「新用户试用期」，必须新增迁移并同步本节。

### 012 新增表说明

| 表 | 关键列 | 说明 |
|---|---|---|
| user_sync_items | openid, resource, record_id, payload JSON, deleted, client_updated_at, server_updated_at | 学习记录级快照；`uk(openid,resource,record_id)`；LWW 以 `client_updated_at` 比较，拉取游标用 `server_updated_at` |
| invite_codes | openid, code, status | 一人一码，服务端生成 6 位去混字符 |
| invite_relations | inviter_openid, invitee_openid, code, inviter_reward, invitee_reward, reward_granted | 被邀请人唯一；只奖励 AI 次数，不做多级、不发佣金 |

同步资源白名单：`mistake / card_note / favorite_set / checkin_set / bookshelf / book_note`。集合类资源（收藏、打卡）用 `record_id='all'` 整集合 LWW，这是已知取舍，不是并集合并。

与上文 DDL 草稿的差异（服务端代码实际依赖）：

- `quotas`：用 `openid + feature + period_type + period_key` 唯一标识（不是 `subject_type/subject_id/period`），统一键名 `uk_quota`。
- `quota_ledgers`：记录 `feature / source / amount / quota_id / entitlement_id / reason / settled_at`，`request_id` 全局唯一。
- `entitlements`：`order_id` 建普通索引用于退款回收；状态 `active/expired/revoked`。
- `users`：新增 `role`（服务端权限位）；初始 `status` 只有 3 值，010 扩为 5 值并加 `formal_at/deleted_at`。
- `auth_tokens`：初始不含 `jti`（010 追加唯一键）；`kind` 有默认值，代码插入时可省略。
- `products`：`status` 用 `ENUM('active','inactive')`（代码按 `active` 过滤），并补 `description/badge/sort_order`。
- `orders`：`client_platform VARCHAR(16)` 由代码写入；`uk_request(openid, request_id)` 在 004 建，010 不再重复 ALTER。
- 010 原先重复 `ADD` 的 orders/products 列已移除，只保留账号表扩展与商品种子。

校验方式：`cd server && npm run check:migrations`（编号连续、MySQL 方言解析、表/列与 services 查询一致）。本机无 MySQL，语义与索引效果仍需实库执行确认。

## 5. Redis 键设计（不入库）
| 键 | 类型 | TTL | 用途 |
|---|---|---|---|
| `rl:{dim}:{id}:{min\|day}` | string 计数 | 60s / 到次日 0 点 | 频控 |
| `quota:{openid}:{date}` | string | 到次日 0 点 | 额度热计数（DB 兜底） |
| `idem:{request_id}` | string | 10 分钟 | AI 幂等 |
| `nonce:{nonce}` | string | 5 分钟 | 防重放 |
| `circuit:ai` | hash | 60s | 熔断状态 |
| `cache:card:today` | string | 10 分钟 | 每日卡片 |
| `cache:books:{category}` | string | 10 分钟 | 书库列表 |
| `lock:{openid}:{action}` | string | 5s | 防重复提交 |

## 6. 关键流程

### 6.1 AI 请求扣额度

```
BEGIN
  SELECT * FROM quotas WHERE ... FOR UPDATE;
  IF used + reserved >= total THEN ROLLBACK; QUOTA_EXHAUSTED
  UPDATE quotas SET reserved = reserved + 1 WHERE ...;
  INSERT quota_ledgers(status='reserved');
COMMIT
→ 调 DSH → 成功：reserved-1, used+1, ledger committed
        → 失败：reserved-1，按策略 refunded 或 used+1
```

### 6.2 支付

```
创建 orders(status=pending, prepay_id)
→ 回调 payment_notifies(去重) → 验签 → orders=paid
→ INSERT entitlements → 幂等（唯一键 order_id+product_id）
→ 异步退款走 refunds，状态机 applied→approved→processing→success
```

### 6.3 打卡

```
INSERT checkins ON DUPLICATE KEY 忽略
→ streak = 昨日存在 ? 昨日 streak+1 : 1
```

### 6.4 注销

```
account_deletions(status=cooling, execute_after=+7d)
→ 到期任务：软删 users、清 token、匿名化 chat/mistake
→ status=executed
```

## 7. 留存与合规

| 数据 | 留存 | 说明 |
|---|---|---|
| ai_usage_logs | 90 天 | 到期归档，不存原文 |
| chat_messages | 180 天 | 用户可手动删除 |
| payment_notifies / orders | 3 年 | 按支付合规要求 |
| data_export_jobs | 7 天 | 文件过期自动清理 |
| 注销用户 | 冷静期 7 天 | 到期物理删除或匿名化 |

## 8. 与接口/页面映射

| 表 | 主要接口 | 页面 |
|---|---|---|
| users / auth_tokens | /api/auth/* | 全局、17 |
| quotas / quota_ledgers | /api/quota、/api/ai/chat | 1、18 |
| products / orders / refunds | /api/plans、/api/orders、/api/pay/* | 18、19 |
| chat_sessions / chat_messages | /api/chat/* | 1 |
| mistakes / review_cards | /api/mistakes、/api/practice | 2-6 |
| daily_cards / card_* / checkins | /api/cards、/api/checkins | 7-12 |
| red_books / book_excerpts / bookshelf | /api/books、/api/shelf | 13-16 |
| learning_reports | /api/report | 6 |
| feedbacks | /api/feedback | 22 |
