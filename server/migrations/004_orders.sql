-- 004 订单
-- 下单写入 client_platform 与 request_id；request_id 与 openid 组合唯一，保证重复点击不重复下单。
-- 状态机：created→paying→paid→fulfilled；可退款 refunding→refunded；超时 closed；失败 failed。

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS orders (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_no         VARCHAR(32) NOT NULL,
  openid           VARCHAR(64) NOT NULL,
  product_id       BIGINT UNSIGNED NOT NULL,
  product_snapshot JSON NOT NULL COMMENT '下单时快照，商品改价不影响历史订单',
  amount_cents     INT NOT NULL,
  currency         CHAR(3) NOT NULL DEFAULT 'CNY',
  status           ENUM('created','paying','paid','fulfilled','refunding','refunded','closed','failed')
                   NOT NULL DEFAULT 'created',
  channel          ENUM('wechat','ios_blocked') NOT NULL DEFAULT 'wechat',
  client_platform  VARCHAR(16) NOT NULL DEFAULT 'android' COMMENT 'ios/android/devtools；iOS 不发起支付',
  request_id       VARCHAR(64) DEFAULT NULL COMMENT '客户端幂等键',
  prepay_id        VARCHAR(64) DEFAULT NULL,
  transaction_id   VARCHAR(64) DEFAULT NULL COMMENT '微信支付单号',
  paid_at          DATETIME(3) DEFAULT NULL,
  fulfilled_at     DATETIME(3) DEFAULT NULL COMMENT '权益已发放',
  closed_at        DATETIME(3) DEFAULT NULL,
  expire_at        DATETIME(3) DEFAULT NULL,
  client_ip        VARCHAR(45) DEFAULT NULL,
  created_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_order_no (order_no),
  UNIQUE KEY uk_transaction (transaction_id),
  UNIQUE KEY uk_request (openid, request_id),
  KEY idx_openid (openid, created_at),
  KEY idx_status (status, expire_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='订单；金额与状态只由服务端推进';
