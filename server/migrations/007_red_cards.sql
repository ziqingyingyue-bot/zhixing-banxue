-- 007 红色日记：来源、卡片、主题、受控漫画、审核记录、心得/收藏/打卡
-- 卡片扩展字段直接建在表上（本迁移为全新库，无需 ALTER）。
-- 发布约束（应用层）：status='published' 必须有 source_id、verified_at、review_id。

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS content_sources (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  source_type  ENUM('party_doc','newspaper','archive','website','book','ministry','other') NOT NULL,
  title        VARCHAR(255) NOT NULL COMMENT '文献/文章/书名',
  author       VARCHAR(128) DEFAULT NULL,
  publisher    VARCHAR(128) DEFAULT NULL,
  publish_date DATE DEFAULT NULL,
  edition      VARCHAR(64) DEFAULT NULL COMMENT '版次/卷期',
  isbn         VARCHAR(32) DEFAULT NULL,
  archive_no   VARCHAR(64) DEFAULT NULL,
  url          VARCHAR(512) DEFAULT NULL,
  license_note VARCHAR(255) DEFAULT NULL COMMENT '授权/公开说明',
  verified_by  VARCHAR(64) DEFAULT NULL,
  verified_at  DATETIME(3) DEFAULT NULL,
  status       ENUM('active','deprecated') NOT NULL DEFAULT 'active',
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_type (source_type, status),
  KEY idx_title (title)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='统一来源库';

CREATE TABLE IF NOT EXISTS content_reviews (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  content_type    ENUM('card','card_comic','book','excerpt','booklist','report_copy') NOT NULL,
  content_id      BIGINT UNSIGNED NOT NULL,
  content_version SMALLINT NOT NULL DEFAULT 1,
  submitter       VARCHAR(64) NOT NULL,
  reviewer        VARCHAR(64) DEFAULT NULL,
  final_reviewer  VARCHAR(64) DEFAULT NULL,
  status          ENUM('pending','reviewing','approved','rejected','revision') NOT NULL DEFAULT 'pending',
  checklist       JSON DEFAULT NULL,
  findings        TEXT DEFAULT NULL,
  comments        TEXT DEFAULT NULL,
  submitted_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reviewed_at     DATETIME(3) DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_content (content_type, content_id, content_version),
  KEY idx_status (status, submitted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='审核留痕；发布前必须 approved';

CREATE TABLE IF NOT EXISTS card_topics (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title       VARCHAR(64) NOT NULL,
  subtitle    VARCHAR(128) DEFAULT NULL,
  description VARCHAR(255) DEFAULT NULL,
  cover_url   VARCHAR(512) DEFAULT NULL,
  sort        INT NOT NULL DEFAULT 0,
  status      ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
  publish_at  DATETIME(3) DEFAULT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_status (status, sort)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='主题合集';

CREATE TABLE IF NOT EXISTS card_topic_items (
  id       BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  topic_id BIGINT UNSIGNED NOT NULL,
  card_id  BIGINT UNSIGNED NOT NULL,
  sort     INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uk_item (topic_id, card_id),
  KEY idx_card (card_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='合集条目';

CREATE TABLE IF NOT EXISTS daily_cards (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  card_date         DATE NOT NULL,
  title             VARCHAR(64) NOT NULL,
  summary           VARCHAR(255) DEFAULT NULL,
  body              TEXT NOT NULL,
  period            VARCHAR(32) DEFAULT NULL,
  tags              JSON DEFAULT NULL,
  topic_ids         JSON DEFAULT NULL COMMENT '所属主题',
  image_template    ENUM('t1','t2','t3','t4','t5','t6') NOT NULL DEFAULT 't1',
  accent            ENUM('red','gold','ink') NOT NULL DEFAULT 'red',
  source_name       VARCHAR(128) NOT NULL,
  source_id         BIGINT UNSIGNED DEFAULT NULL COMMENT 'content_sources.id',
  source_url        VARCHAR(512) DEFAULT NULL,
  source_note       VARCHAR(255) DEFAULT NULL,
  verifier          VARCHAR(64) DEFAULT NULL,
  verified_at       DATETIME(3) DEFAULT NULL,
  review_id         BIGINT UNSIGNED DEFAULT NULL COMMENT '最近审核记录',
  comic_id          BIGINT UNSIGNED DEFAULT NULL COMMENT '已审核漫画',
  ai_interpretation TEXT DEFAULT NULL COMMENT '预生成深度解读（已审核）',
  free_days         TINYINT NOT NULL DEFAULT 7 COMMENT '免费回看天数',
  status            ENUM('draft','reviewed','published','archived') NOT NULL DEFAULT 'draft',
  published_at      DATETIME(3) DEFAULT NULL,
  created_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_date (card_date),
  KEY idx_status (status, published_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='每日卡片；未核验不得发布';

CREATE TABLE IF NOT EXISTS card_comics (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  card_id          BIGINT UNSIGNED NOT NULL,
  template_id      VARCHAR(32) NOT NULL COMMENT 't1-t6，服务端定义',
  template_version SMALLINT NOT NULL DEFAULT 1,
  params           JSON NOT NULL COMMENT '槽位参数，非自由 prompt',
  asset_url        VARCHAR(512) NOT NULL,
  ai_assisted      TINYINT NOT NULL DEFAULT 1,
  review_status    ENUM('draft','reviewing','approved','rejected') NOT NULL DEFAULT 'draft',
  review_id        BIGINT UNSIGNED DEFAULT NULL,
  created_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_card (card_id, review_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='模板生成、人工复核；无用户自由输入';

CREATE TABLE IF NOT EXISTS card_notes (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  card_id    BIGINT UNSIGNED NOT NULL,
  openid     VARCHAR(64) NOT NULL,
  content    TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_openid (openid, created_at),
  KEY idx_card (card_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='红色心得';

CREATE TABLE IF NOT EXISTS card_interactions (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  card_id    BIGINT UNSIGNED NOT NULL,
  openid     VARCHAR(64) NOT NULL,
  action     ENUM('favorite','qa','share') NOT NULL,
  request_id VARCHAR(64) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_openid (openid, created_at),
  KEY idx_card (card_id, action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='收藏/问答/分享';

CREATE TABLE IF NOT EXISTS checkins (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid       VARCHAR(64) NOT NULL,
  card_id      BIGINT UNSIGNED NOT NULL,
  checkin_date DATE NOT NULL,
  streak       INT NOT NULL DEFAULT 1,
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_openid_date (openid, checkin_date),
  KEY idx_openid (openid, checkin_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='打卡；断签不清零累计值';
