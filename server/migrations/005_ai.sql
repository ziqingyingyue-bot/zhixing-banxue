-- 005 AI 会话
-- 消息正文只在这里保存；ai_usage_logs（011）只存 hash 与长度。

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS chat_sessions (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='会话；历史抽屉数据源';

CREATE TABLE IF NOT EXISTS chat_messages (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='对话消息；180 天后归档';
