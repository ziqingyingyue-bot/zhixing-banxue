-- 001 身份：用户与登录 token（MySQL 8.0 / InnoDB / utf8mb4）
-- 正式账号是 users.status 的升级，不另建表；手机号只存密文与 hash。
-- 010 会扩展 status 枚举并追加 formal_at / deleted_at，因此这里不建这两列。

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid         VARCHAR(64)  NOT NULL COMMENT '微信 openid（静默获取）',
  unionid        VARCHAR(64)  DEFAULT NULL,
  nickname       VARCHAR(64)  DEFAULT NULL,
  avatar_url     VARCHAR(512) DEFAULT NULL,
  role           VARCHAR(16)  NOT NULL DEFAULT 'user' COMMENT 'user/admin，仅服务端使用',
  phone_enc      VARBINARY(255) DEFAULT NULL COMMENT '加密手机号，解密需审计',
  phone_hash     CHAR(64)     DEFAULT NULL COMMENT '手机号 hash，用于唯一性',
  status         ENUM('guest','formal','deleted') NOT NULL DEFAULT 'guest' COMMENT '010 扩展为 guest/pending_verify/formal/deleting/deleted',
  age_band       ENUM('unknown','under14','14to18','adult') NOT NULL DEFAULT 'unknown',
  grade          VARCHAR(16)  DEFAULT NULL COMMENT '初一/高一…',
  subject_focus  VARCHAR(32)  NOT NULL DEFAULT 'math',
  last_active_at DATETIME(3)  DEFAULT NULL,
  created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_openid (openid),
  UNIQUE KEY uk_phone_hash (phone_hash),
  KEY idx_status_active (status, last_active_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户：游客与正式账号共用一行';

CREATE TABLE IF NOT EXISTS auth_tokens (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_hash CHAR(64)  NOT NULL COMMENT 'sha256(token)，不存原文',
  openid     VARCHAR(64) NOT NULL,
  device_id  VARCHAR(64) DEFAULT NULL,
  ip         VARCHAR(45) DEFAULT NULL,
  kind       ENUM('guest','user') NOT NULL DEFAULT 'guest',
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_token_hash (token_hash),
  KEY idx_openid (openid, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='会话 token，支持吊销；010 追加 jti';
