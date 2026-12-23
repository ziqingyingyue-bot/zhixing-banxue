-- 008 红色书库：书目、目录、摘录、书单、书架、笔记
-- 只存元数据、目录与摘录，不设全文/下载/音频字段；摘录 ≤300 字。
-- red_books / book_excerpts 的扩展字段直接建在表上（本迁移为全新库）。

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS red_books (
  id                   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title                VARCHAR(128) NOT NULL,
  author               VARCHAR(64) DEFAULT NULL,
  publisher            VARCHAR(128) DEFAULT NULL,
  publish_year         SMALLINT DEFAULT NULL,
  category             VARCHAR(32) DEFAULT NULL,
  theme_tags           JSON DEFAULT NULL,
  intro                TEXT DEFAULT NULL,
  background_note      TEXT DEFAULT NULL COMMENT '历史背景导读（人工）',
  cover_url            VARCHAR(512) DEFAULT NULL,
  source_name          VARCHAR(128) NOT NULL,
  source_id            BIGINT UNSIGNED DEFAULT NULL,
  source_url           VARCHAR(512) DEFAULT NULL,
  source_note          VARCHAR(255) DEFAULT NULL,
  background_source_id BIGINT UNSIGNED DEFAULT NULL,
  verifier             VARCHAR(64) DEFAULT NULL,
  verified_at          DATETIME(3) DEFAULT NULL,
  review_id            BIGINT UNSIGNED DEFAULT NULL,
  status               ENUM('draft','reviewed','published','archived') NOT NULL DEFAULT 'draft',
  sort                 INT NOT NULL DEFAULT 0,
  created_at           DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at           DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_category (category, status),
  KEY idx_status (status, sort)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='书目：无全文、无音频字段';

CREATE TABLE IF NOT EXISTS book_toc (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  book_id    BIGINT UNSIGNED NOT NULL,
  parent_id  BIGINT UNSIGNED DEFAULT NULL,
  title      VARCHAR(128) NOT NULL,
  level      TINYINT NOT NULL DEFAULT 1,
  sort       INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_book (book_id, sort)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='目录，仅标题层级，无正文';

CREATE TABLE IF NOT EXISTS book_excerpts (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  book_id     BIGINT UNSIGNED NOT NULL,
  toc_id      BIGINT UNSIGNED DEFAULT NULL,
  content     TEXT NOT NULL COMMENT '≤300 字',
  chapter_ref VARCHAR(64) DEFAULT NULL COMMENT '章节/篇名',
  page_ref    VARCHAR(32) DEFAULT NULL,
  source_id   BIGINT UNSIGNED DEFAULT NULL COMMENT '摘录出处',
  review_id   BIGINT UNSIGNED DEFAULT NULL,
  verified    TINYINT NOT NULL DEFAULT 0,
  sort        INT NOT NULL DEFAULT 0,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_book (book_id, sort)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='摘录，导读的唯一正文依据';

CREATE TABLE IF NOT EXISTS booklists (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='主题书单 / 阅读路径';

CREATE TABLE IF NOT EXISTS booklist_items (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  booklist_id BIGINT UNSIGNED NOT NULL,
  book_id     BIGINT UNSIGNED NOT NULL,
  sort        INT NOT NULL DEFAULT 0,
  step        TINYINT DEFAULT NULL COMMENT '阅读路径的第几步',
  PRIMARY KEY (id),
  UNIQUE KEY uk_item (booklist_id, book_id),
  KEY idx_book (book_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='书单条目';

CREATE TABLE IF NOT EXISTS bookshelf (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='我的书库';

CREATE TABLE IF NOT EXISTS book_notes (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='书库笔记';
