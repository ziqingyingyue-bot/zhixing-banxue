-- 015：季度会员优惠角标口径修正
--
-- 背景：014 把季度价从 49 调成 45、月付从 19 调成 20 之后，
-- 季付(45) 相比月付×3(60) 实际省 15 元，而角标与描述仍写「省 8 元」，与价格对不上。
-- 这里把角标和描述一起改成 15 元，保证页面口径自洽。
--
-- 只动 vip_quarter 这一行，其余商品不受影响。

SET NAMES utf8mb4;

UPDATE products
   SET badge = '省 15 元',
       description = '连续 90 天会员，较月卡省 15 元',
       updated_at = NOW()
 WHERE code = 'vip_quarter';
