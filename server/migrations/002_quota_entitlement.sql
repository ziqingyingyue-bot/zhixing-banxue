-- 002 额度与权益
-- quotas 是周期快照（openid + feature + 周期唯一）；quota_ledgers 是预扣流水（request_id 幂等）。
-- 包次额度走 entitlements（kind='pack'），不占 quotas。

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS quotas (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid      VARCHAR(64) NOT NULL,
  feature     VARCHAR(32) NOT NULL,
  period_type ENUM('day','week','month') NOT NULL,
  period_key  VARCHAR(16) NOT NULL COMMENT '2026-10-20 / 2026-W43 / 2026-10',
  total       INT NOT NULL DEFAULT 0,
  used        INT NOT NULL DEFAULT 0,
  reserved    INT NOT NULL DEFAULT 0 COMMENT '预扣未结算',
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_quota (openid, feature, period_type, period_key),
  KEY idx_openid (openid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='额度快照；免费与会员按周期分别计数';

CREATE TABLE IF NOT EXISTS quota_ledgers (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id     VARCHAR(64) NOT NULL,
  openid         VARCHAR(64) NOT NULL,
  feature        VARCHAR(32) NOT NULL,
  scenario       VARCHAR(16) DEFAULT NULL COMMENT 'qa/mistake/card/card_deep/book/book_thread/report/image',
  source         ENUM('free','vip','pack') NOT NULL,
  amount         INT NOT NULL DEFAULT 1,
  status         ENUM('reserved','committed','refunded') NOT NULL DEFAULT 'reserved',
  quota_id       BIGINT UNSIGNED DEFAULT NULL,
  entitlement_id BIGINT UNSIGNED DEFAULT NULL,
  reason         VARCHAR(64) DEFAULT NULL,
  settled_at     DATETIME(3) DEFAULT NULL,
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_request (request_id) COMMENT '幂等：一次请求只扣一次',
  KEY idx_openid_time (openid, created_at),
  KEY idx_feature_day (feature, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='额度流水，可对账';

CREATE TABLE IF NOT EXISTS entitlements (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid     VARCHAR(64) NOT NULL,
  order_id   BIGINT UNSIGNED DEFAULT NULL,
  product_id BIGINT UNSIGNED DEFAULT NULL,
  kind       ENUM('monthly','pack') NOT NULL,
  feature    VARCHAR(32) NOT NULL DEFAULT 'all' COMMENT '月卡为 all；次数包为对应 feature',
  total      INT NOT NULL DEFAULT 0 COMMENT '次数包总量；月卡为 0',
  used       INT NOT NULL DEFAULT 0,
  valid_from DATETIME(3) NOT NULL,
  valid_to   DATETIME(3) NOT NULL,
  status     ENUM('active','expired','revoked') NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_openid (openid, kind, feature, status, valid_to),
  KEY idx_order (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='权益：会员月卡 / 次数包';
