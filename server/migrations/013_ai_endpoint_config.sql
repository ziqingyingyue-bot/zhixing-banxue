-- 013：AI 端点配置（前端可填写 API Key）
-- 只存管理员在小程序「AI 设置」页填写的端点信息；Key 用 AES-256-GCM 加密后落库，
-- 读取接口永远只返回掩码（sk-****abcd），不回传明文。
-- 环境变量（DSH_BASE_URL / DSH_API_KEY / DSH_MODEL）优先级高于本表，便于生产用密钥管理下发。

CREATE TABLE IF NOT EXISTS ai_endpoint_config (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  name          VARCHAR(64)  NOT NULL DEFAULT 'default' COMMENT '配置名，单实例固定 default',
  base_url      VARCHAR(255) NOT NULL DEFAULT '' COMMENT 'OpenAI 兼容端点根地址，如 https://api.deepseek.com',
  model         VARCHAR(128) NOT NULL DEFAULT '' COMMENT '模型名，如 deepseek-chat',
  path          VARCHAR(128) NOT NULL DEFAULT '/v1/chat/completions' COMMENT '补全路径',
  api_key_enc   VARBINARY(512) NULL COMMENT 'API Key 密文（AES-256-GCM：iv12+tag16+data）',
  api_key_hint  VARCHAR(32)  NOT NULL DEFAULT '' COMMENT 'Key 掩码提示，如 sk-****abcd，仅用于前端回显',
  temperature   DECIMAL(3,2) NOT NULL DEFAULT 0.60 COMMENT '采样温度',
  max_tokens    INT UNSIGNED NOT NULL DEFAULT 800 COMMENT '单次最大输出 token',
  enabled       TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1=启用真实上游，0=回落本地 mock 流',
  last_ok_at    DATETIME     NULL COMMENT '最近一次连接测试成功时间',
  last_error    VARCHAR(255) NOT NULL DEFAULT '' COMMENT '最近一次失败原因（脱敏，不含 Key）',
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_ai_endpoint_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='AI 端点配置（Key 加密存储）';
