-- 016：用户自带 AI Key（BYOK，Bring Your Own Key）
--
-- 设计：
-- - 每个用户可以保存一份自己的端点配置；用自己的 Key 调 AI 时不扣平台额度。
-- - Key 同样 AES-256-GCM 加密存储，读取接口只回掩码。
-- - 未配置个人 Key 时，回落到全局配置（ai_endpoint_config），此时正常扣额度。
--
-- 优先级（服务端 services/ai-config.js 实现）：
--   用户个人启用配置 > 环境变量 > 全局库配置 > 本地 mock 流

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS user_ai_endpoints (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  openid        VARCHAR(64)  NOT NULL COMMENT '所属用户',
  base_url      VARCHAR(255) NOT NULL DEFAULT '' COMMENT 'OpenAI 兼容端点根地址',
  model         VARCHAR(128) NOT NULL DEFAULT '' COMMENT '模型名',
  path          VARCHAR(128) NOT NULL DEFAULT '/v1/chat/completions' COMMENT '补全路径',
  api_key_enc   VARBINARY(512) NULL COMMENT 'API Key 密文（AES-256-GCM）',
  api_key_hint  VARCHAR(32)  NOT NULL DEFAULT '' COMMENT 'Key 掩码提示，如 sk-****abcd',
  temperature   DECIMAL(3,2) NOT NULL DEFAULT 0.60 COMMENT '采样温度',
  max_tokens    INT UNSIGNED NOT NULL DEFAULT 800 COMMENT '单次最大输出 token',
  enabled       TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1=使用自己的 Key（不扣平台额度）',
  last_ok_at    DATETIME     NULL COMMENT '最近一次连接测试成功时间',
  last_error    VARCHAR(255) NOT NULL DEFAULT '' COMMENT '最近一次失败原因（不含 Key）',
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_user_ai_openid (openid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='用户自带的 AI 端点（自带 Key 不扣额度）';
