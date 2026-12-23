-- 策划书定价落地（2026-11）。
--
-- 与上一版的差异：
--   月度会员   2000 → 1900（19 元）
--   季度会员   4500 → 4900（49 元 / 90 天）
--   深度解析   3500 →  990（9.9 元 / 10 次，有效期 1 年，原为 35 元）
--   AI 问答包  4500 →  600（6 元 / 50 次，原为 45 元）
--
-- 权益口径同时变化，代码在 lib/features.js：
--   会员不再按「每个功能各给多少次」，改为所有 AI 功能共用 21 万 token/天；
--   免费新增「拍照录题 5 次/天」。
--   商品描述必须与之一致，否则商品页承诺与实际不符。
--
-- 注意：已产生订单的 product_snapshot 不会被改动（价格快照），只影响后续下单。

UPDATE products SET price_cents = 1900, description = '全部 AI 功能共用 21 万 token/天（约 70 次普通调用）+ 云同步、学情报告与深度导读'
 WHERE code = 'vip_month';

UPDATE products SET price_cents = 4900, badge = '省 8 元', description = '连续 90 天会员，较月卡省 8 元'
 WHERE code = 'vip_quarter';

UPDATE products SET price_cents = 990, description = '错题深度解析 10 次，有效期 1 年'
 WHERE code = 'pack_deep_10';

UPDATE products SET price_cents = 600, description = 'AI 问答 50 次，当日额度用尽后自动使用'
 WHERE code = 'pack_ai_50';
