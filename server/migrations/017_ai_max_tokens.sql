-- 提高默认输出预算。
--
-- 背景：ai_endpoint_config.max_tokens 默认 800，且数据库值优先于 DSH_MAX_TOKENS。
-- 换成 deepseek-flash（推理模型）后，带图片的题目会先输出 reasoning_content，
-- 800 常被思考吃光，正文为空（finish_reason=length），用户看到的是「AI 未返回内容」。
--
-- 3000 足够：实测一道带图题约 900~2000 token 就能完整作答。
-- 已有配置若仍是旧的 800，一并抬到 3000；选更大的值说明有意调过，不动它。
--
-- 用 MODIFY 而不是 ALTER COLUMN ... SET DEFAULT：
-- scripts/check-migrations.js 的静态解析器只认 MODIFY 这类标准子句。

ALTER TABLE ai_endpoint_config
  MODIFY COLUMN max_tokens int unsigned NOT NULL DEFAULT 3000;

UPDATE ai_endpoint_config
   SET max_tokens = 3000
 WHERE max_tokens <= 800;
