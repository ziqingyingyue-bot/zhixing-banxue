-- 003 商品
-- 价格以分计；客户端只传 product_id，金额以服务端 products.price_cents 为准。
-- 种子数据在 010（ON DUPLICATE KEY UPDATE）。

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS products (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code          VARCHAR(32) NOT NULL COMMENT 'vip_month / pack_deep_10 …',
  name          VARCHAR(64) NOT NULL,
  description   VARCHAR(255) DEFAULT NULL,
  kind          ENUM('monthly','pack') NOT NULL DEFAULT 'monthly',
  feature       VARCHAR(32) DEFAULT NULL COMMENT '次数包对应的 feature',
  price_cents   INT NOT NULL,
  currency      CHAR(3) NOT NULL DEFAULT 'CNY',
  quota_amount  INT NOT NULL DEFAULT 0 COMMENT '次数包数量',
  duration_days INT NOT NULL DEFAULT 30 COMMENT '会员天数 / 包有效期',
  badge         VARCHAR(16) DEFAULT NULL COMMENT '推荐 / 省 8 元',
  sort_order    INT NOT NULL DEFAULT 0,
  features      JSON DEFAULT NULL,
  status        ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_code (code),
  KEY idx_status_sort (status, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='商品定义，价格以分计';
