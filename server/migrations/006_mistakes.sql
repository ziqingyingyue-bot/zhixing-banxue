-- 006 错题与微复习
-- 错题只接受手动/粘贴文本，不设图片字段；掌握度 0~1。

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS knowledge_points (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='知识点树，用于溯源与前置诊断';

CREATE TABLE IF NOT EXISTS mistakes (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid         VARCHAR(64) NOT NULL,
  subject        VARCHAR(16) NOT NULL DEFAULT 'math',
  grade          VARCHAR(16) DEFAULT NULL,
  source         ENUM('manual','paste') NOT NULL DEFAULT 'manual',
  stem           MEDIUMTEXT NOT NULL,
  options        JSON DEFAULT NULL,
  type           ENUM('choice','multi','judge','fill','short') NOT NULL DEFAULT 'choice',
  user_answer    TEXT DEFAULT NULL,
  correct_answer TEXT DEFAULT NULL,
  analysis       JSON DEFAULT NULL COMMENT '错因/分步讲解/关键一步/前置知识',
  kp_ids         JSON DEFAULT NULL,
  difficulty     TINYINT NOT NULL DEFAULT 0,
  mastery        DECIMAL(3,2) NOT NULL DEFAULT 0.00,
  status         ENUM('analyzing','done','failed') NOT NULL DEFAULT 'done',
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at     DATETIME(3) DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_openid (openid, created_at),
  KEY idx_status (openid, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='错题；无图片字段';

CREATE TABLE IF NOT EXISTS review_cards (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid         VARCHAR(64) NOT NULL,
  mistake_id     BIGINT UNSIGNED NOT NULL,
  due_at         DATETIME(3) NOT NULL,
  interval_days  INT NOT NULL DEFAULT 1,
  ease           DECIMAL(4,2) NOT NULL DEFAULT 2.50,
  reps           INT NOT NULL DEFAULT 0,
  lapses         INT NOT NULL DEFAULT 0,
  last_review_at DATETIME(3) DEFAULT NULL,
  status         ENUM('active','mastered','paused') NOT NULL DEFAULT 'active',
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_due (openid, status, due_at),
  KEY idx_mistake (mistake_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='微复习计划（SM-2 简化）';

CREATE TABLE IF NOT EXISTS practice_sets (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid      VARCHAR(64) NOT NULL,
  rule_params JSON DEFAULT NULL COMMENT '薄弱点与参数',
  items       JSON NOT NULL COMMENT '题目与作答',
  total       INT NOT NULL DEFAULT 0,
  correct     INT NOT NULL DEFAULT 0,
  status      ENUM('doing','done') NOT NULL DEFAULT 'doing',
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  finished_at DATETIME(3) DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_openid (openid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='个性化推题记录，规则引擎为主';
