-- 011: AI 调用日志（只存摘要，不存题干原文）
-- 依赖：001 基础表。MySQL 8.0+
CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid        VARCHAR(64) NOT NULL,
  request_id    VARCHAR(64) NOT NULL,
  scenario      VARCHAR(24) NOT NULL,
  model         VARCHAR(48) NOT NULL DEFAULT '',
  tokens_in     INT UNSIGNED NOT NULL DEFAULT 0,
  tokens_out    INT UNSIGNED NOT NULL DEFAULT 0,
  latency_ms    INT UNSIGNED NOT NULL DEFAULT 0,
  status        ENUM('ok','error','blocked','fallback') NOT NULL DEFAULT 'ok',
  error_code    VARCHAR(40) DEFAULT NULL,
  quota_cost    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  input_hash    CHAR(64) NOT NULL DEFAULT '',
  input_len     INT UNSIGNED NOT NULL DEFAULT 0,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ai_usage_request (openid, request_id),
  KEY idx_ai_usage_openid_time (openid, created_at),
  KEY idx_ai_usage_status_time (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='AI 调用审计（不含原文）';
