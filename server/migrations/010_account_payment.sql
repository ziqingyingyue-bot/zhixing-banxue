-- 010 账号体系与支付（MySQL 8.0）
-- 前提：001~009 已执行（docs/06 为设计底稿）。
-- 如你的 auth_tokens/users/orders/products 字段与本文件不一致，请先对齐再执行。
-- 本文件可整体重复执行前请自行确认 ALTER 的幂等性（课程演示只需执行一次）。

SET NAMES utf8mb4;

-- ── 用户状态扩展 ─────────────────────────────────────────
ALTER TABLE users
  MODIFY COLUMN status ENUM('guest', 'pending_verify', 'formal', 'deleting', 'deleted') NOT NULL DEFAULT 'guest',
  ADD COLUMN formal_at DATETIME NULL AFTER status,
  ADD COLUMN deleted_at DATETIME NULL AFTER formal_at;

-- ── token 增加 jti（回调/吊销用）────────────────────────
ALTER TABLE auth_tokens
  ADD COLUMN jti VARCHAR(40) NULL AFTER token_hash,
  ADD UNIQUE KEY uk_auth_jti (jti);

-- ── 多端 openid 映射 ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_openids (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid VARCHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  unionid VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_openid (openid),
  KEY idx_user (user_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = 'openid 到用户的映射，换机合并用';

-- ── 短信验证码（手机号只存 hash）─────────────────────────
CREATE TABLE IF NOT EXISTS sms_codes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  phone_hash CHAR(64) NOT NULL,
  scene ENUM('bind', 'delete') NOT NULL DEFAULT 'bind',
  code_hash CHAR(64) NOT NULL,
  used TINYINT NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_phone_scene (phone_hash, scene, used, expires_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '短信验证码，5 分钟过期';

-- ── 未成年人监护人同意 ───────────────────────────────────
CREATE TABLE IF NOT EXISTS minor_consents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid VARCHAR(64) NOT NULL,
  guardian_name VARCHAR(40) NOT NULL,
  guardian_phone_enc VARCHAR(255) NULL,
  consent_version VARCHAR(16) NOT NULL,
  agreed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at DATETIME NULL,
  status ENUM('active', 'revoked') NOT NULL DEFAULT 'active',
  PRIMARY KEY (id),
  KEY idx_openid (openid)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '未成年支付监护人同意留痕';

-- ── 注销申请（7 天冷静期）────────────────────────────────
CREATE TABLE IF NOT EXISTS account_deletions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid VARCHAR(64) NOT NULL,
  status ENUM('cooling', 'cancelled', 'done') NOT NULL DEFAULT 'cooling',
  delete_after DATETIME NOT NULL,
  cancelled_at DATETIME NULL,
  done_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_openid_status (openid, status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '账号注销申请与冷静期';

-- ── 数据导出任务 ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS data_export_jobs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid VARCHAR(64) NOT NULL,
  status ENUM('pending', 'done', 'failed') NOT NULL DEFAULT 'pending',
  file_url VARCHAR(500) NULL,
  expires_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_openid (openid)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '学习记录导出任务，文件 7 天过期';

-- ── 支付回调流水（按 notify_id 去重）─────────────────────
CREATE TABLE IF NOT EXISTS payment_notifies (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  notify_id VARCHAR(80) NOT NULL,
  order_no VARCHAR(40) NOT NULL,
  transaction_id VARCHAR(64) NULL,
  amount_cents INT UNSIGNED NOT NULL DEFAULT 0,
  source ENUM('notify', 'query', 'mock') NOT NULL DEFAULT 'notify',
  processed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_notify (notify_id),
  KEY idx_order (order_no)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '回调原始流水，去重与审计';

-- ── 退款单 ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS refunds (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  refund_no VARCHAR(40) NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  order_no VARCHAR(40) NOT NULL,
  openid VARCHAR(64) NOT NULL,
  amount_cents INT UNSIGNED NOT NULL,
  reason VARCHAR(200) NULL,
  status ENUM('pending', 'processing', 'success', 'failed') NOT NULL DEFAULT 'pending',
  auto TINYINT NOT NULL DEFAULT 1,
  channel_refund_id VARCHAR(64) NULL,
  fail_reason VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  success_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_refund_no (refund_no),
  KEY idx_order (order_id),
  KEY idx_openid (openid)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '退款单，mock 模式直接成功';

-- ── 商品种子：价格以「分」为单位，客户端不传价格 ─────────
-- 商品列（kind/feature/quota_amount/duration_days/badge/sort_order/description）
-- 已在 003_products.sql 建好，这里只做幂等种子。
INSERT INTO products (code, name, description, price_cents, kind, feature, quota_amount, duration_days, badge, sort_order, status)
VALUES
  ('vip_month', '月度会员', '全部红色增值权益 + AI 问答 500 次/天', 1900, 'monthly', NULL, 0, 30, '推荐', 1, 'active'),
  ('vip_quarter', '季度会员', '连续 90 天会员，较月卡省 8 元', 4900, 'monthly', NULL, 0, 90, '省 8 元', 2, 'active'),
  ('pack_deep_10', '深度解析 10 次', '错题深度解析次数包，有效期 1 年', 990, 'pack', 'mistake_deep', 10, 365, NULL, 3, 'active'),
  ('pack_ai_50', 'AI 问答 50 次', '当日额度用尽后自动使用次数包', 600, 'pack', 'ai_chat', 50, 365, NULL, 4, 'active')
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  description = VALUES(description),
  price_cents = VALUES(price_cents),
  kind = VALUES(kind),
  feature = VALUES(feature),
  quota_amount = VALUES(quota_amount),
  duration_days = VALUES(duration_days),
  badge = VALUES(badge),
  sort_order = VALUES(sort_order),
  status = 'active';
