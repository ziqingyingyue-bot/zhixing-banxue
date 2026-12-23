-- 012 学习数据云同步 + 邀请归因
-- 同步是「记录级快照」：客户端记录 id + payload + 客户端更新时间，服务端只做 LWW 合并。
-- 这样错题/心得/书架/笔记不必等各自领域表全部接通就能先同步；接内容库后再落领域表。
-- 邀请：邀请码由服务端生成，被邀请人必须已绑定手机号，奖励只发一次。

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS user_sync_items (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid            VARCHAR(64) NOT NULL,
  resource          VARCHAR(32) NOT NULL COMMENT 'mistake/card_note/favorite_set/checkin_set/bookshelf/book_note',
  record_id         VARCHAR(64) NOT NULL COMMENT '客户端记录 id；集合类资源固定 all',
  payload           JSON DEFAULT NULL COMMENT '记录内容；删除时为空',
  deleted           TINYINT NOT NULL DEFAULT 0,
  client_updated_at DATETIME(3) NOT NULL COMMENT '客户端 LWW 时间',
  server_updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_sync_item (openid, resource, record_id),
  KEY idx_sync_pull (openid, server_updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='学习数据云同步（记录级快照）';

CREATE TABLE IF NOT EXISTS invite_codes (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid     VARCHAR(64) NOT NULL,
  code       VARCHAR(16) NOT NULL,
  status     ENUM('active','disabled') NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_openid (openid),
  UNIQUE KEY uk_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='邀请码，一人一码';

CREATE TABLE IF NOT EXISTS invite_relations (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  inviter_openid VARCHAR(64) NOT NULL,
  invitee_openid VARCHAR(64) NOT NULL,
  code           VARCHAR(16) NOT NULL,
  inviter_reward INT NOT NULL DEFAULT 0 COMMENT '奖励 AI 次数',
  invitee_reward INT NOT NULL DEFAULT 0,
  reward_granted TINYINT NOT NULL DEFAULT 0,
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_invitee (invitee_openid),
  KEY idx_inviter (inviter_openid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='邀请关系；不记录多级，不发佣金';
