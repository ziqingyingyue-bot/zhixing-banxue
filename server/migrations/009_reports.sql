-- 009 学情报告与反馈
-- 报告数字来自统计，AI 只写总结文案；报告以 period_key 幂等。

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS learning_reports (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid       VARCHAR(64) NOT NULL,
  period       ENUM('week','month') NOT NULL,
  period_key   VARCHAR(16) NOT NULL COMMENT '2026-W43 / 2026-10',
  stats        JSON NOT NULL COMMENT '题量/正确率/薄弱点/连续打卡',
  ai_summary   TEXT DEFAULT NULL,
  confidence   TINYINT DEFAULT NULL,
  generated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_openid_period (openid, period, period_key),
  KEY idx_openid (openid, generated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='报告；AI 只写总结';

CREATE TABLE IF NOT EXISTS feedbacks (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid     VARCHAR(64) DEFAULT NULL,
  type       ENUM('bug','content','payment','other') NOT NULL DEFAULT 'other',
  content    TEXT NOT NULL,
  contact    VARCHAR(64) DEFAULT NULL,
  status     ENUM('open','processing','closed') NOT NULL DEFAULT 'open',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='反馈与客服工单';
