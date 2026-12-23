-- 014：调整商品价格
--
-- 调整后价格（以分计）：
--   vip_month       月度会员        2000  (20.00 元)
--   vip_quarter     季度会员        4500  (45.00 元)
--   pack_deep_10    深度解析 10 次   3500  (35.00 元)
--   pack_ai_50      AI 问答 50 次    4500  (45.00 元)
--
-- 只改价格，不改名称、次数（quota_amount）、有效期与角标。
-- 用 code 做定位而不是 id，避免不同环境自增 id 不一致。
-- 已支付订单不受影响：订单表存的是 product_snapshot 快照，改价不会回溯历史订单金额。

SET NAMES utf8mb4;

UPDATE products SET price_cents = 2000, updated_at = NOW() WHERE code = 'vip_month';
UPDATE products SET price_cents = 4500, updated_at = NOW() WHERE code = 'vip_quarter';
UPDATE products SET price_cents = 3500, updated_at = NOW() WHERE code = 'pack_deep_10';
UPDATE products SET price_cents = 4500, updated_at = NOW() WHERE code = 'pack_ai_50';
