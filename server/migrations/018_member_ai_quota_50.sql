-- 会员每日 AI 问答额度：500 次 → 50 次。
--
-- 改的是两处口径，必须同时改，否则商品页说 500、实际只给 50，属于虚假宣传：
--   1. products 里 vip_month 的 description 文案（用户能看到的）
--   2. 权益矩阵 lib/features.js 的 vip.limit（代码，不在迁移里）
--
-- 只改文案不动价格。次数包 pack_ai_50（50 次 / 45 元）保持不变：
-- 它在「当日额度用尽后」兜底，与日额度是叠加关系。
--
-- 注意：既有会员如果今天已经用过 50 次以上，剩余会立刻归零（resolveAccess 用
-- Math.max(0, limit - used) 保证不出现负数），次日 0 点按 UTC+8 重置。

UPDATE products
   SET description = '全部红色增值权益 + AI 问答 50 次/天'
 WHERE code = 'vip_month';
