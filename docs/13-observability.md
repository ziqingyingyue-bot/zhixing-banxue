# 13 · 可观测性、熔断与对账告警（A4）

> 版本 v0.9.0。目标：线上出问题时能回答三件事——**是否还活着、坏在哪、有没有人知道**。
> 全部为进程内实现，不依赖外部 APM；外部告警通过可选 webhook 接出。

## 1. 三个探针

| 接口 | 用途 | 行为 |
|---|---|---|
| `GET /api/health` | 存活探针 | 200：`status/up`、版本、运行时长、AI 熔断状态；不查数据库 |
| `GET /api/ready` | 就绪探针 | `SELECT 1` 成功 200；超时/失败 503 `NOT_READY`，供负载均衡摘流 |
| `GET /api/metrics` | 指标快照 | 需 `METRICS_TOKEN` + `x-metrics-token` 头；未配置 token 时 404，错误 token 401 |

`/api/metrics` 返回：计数器、耗时统计、AI 熔断状态、最近 20 条告警。**不包含**题干、手机号、openid 明文或任何用户数据。

## 2. 指标

统一由 `server/src/lib/metrics.js` 记录，`/api/ready` 超时、限频、支付回调失败等关键路径都已埋点。

| 类别 | 指标 |
|---|---|
| HTTP | `http_requests_total`、`http_status_2xx/3xx/4xx/5xx_total`、`http_request_ms`（count/avg/max） |
| AI | `ai_requests_total`、`ai_ok_total`、`ai_error_total`、`ai_timeout_total`、`ai_blocked_total`、`ai_circuit_rejected_total`、`ai_client_closed_total` |
| 支付 | `pay_notify_total`、`pay_notify_failed_total`、`pay_notify_rejected_total`、`refund_notify_total`、`pay_mock_total` |
| 稳定性 | `rate_limited_total`、`unhandled_error_total`、`readiness_fail_total`、`maintenance_runs_total` |

耗时只保留计数、平均、最大值，不做分位数（避免进程内保留大量样本）；需要 P95/P99 时接云监控。

## 3. AI 熔断

实现：`server/src/lib/circuit.js`，单例在 `server/src/lib/ai-breaker.js`，由环境变量控制：

- `AI_CIRCUIT_THRESHOLD`（默认 5）：连续失败次数阈值；成功一次清零。
- `AI_CIRCUIT_COOLDOWN_MS`（默认 60000）：打开后的冷却期。

状态机：

```
closed ──失败≥阈值──► open ──冷却结束──► half_open
  ▲                                          │
  └──────────── 探测成功 ────────────────────┘
                    探测失败 → open（重新计时）
```

- `open` 期间新请求在**额度预扣之前**直接返回 503 `AI_UPSTREAM_ERROR`，附 `retryAfterMs`，不消耗用户额度。
- `half_open` 只放 1 个探测请求；探测请求卡住超过一个冷却期会自动换一个探测，避免永久半开。
- 只统计上游异常/超时/空输出；内容拦截、客户端主动断开不计入失败，避免误熔断。
- 熔断状态写入 `/api/health`，告警 key 为 `ai_circuit_open`。

客户端已有对应文案：`AI_UPSTREAM_ERROR` →「AI 服务暂时不可用，请稍后重试」，并保留「重新回答」。

## 4. 告警

实现：`server/src/lib/alerts.js`。

- 同一 `key` 在 `ALERT_MIN_INTERVAL_MS`（默认 5 分钟）内只发一次，避免刷屏。
- 默认写 `console.error`；配置 `ALERT_WEBHOOK_URL` 后 POST JSON（企业微信/飞书/Slack 机器人均可），3 秒超时，失败只打日志。
- 最近 50 条保存在内存，`/api/metrics` 返回最近 20 条。

触发的告警：

| key | 触发点 |
|---|---|
| `ai_upstream_error` | AI 上游失败/超时/空输出，附带熔断状态 |
| `ai_circuit_open` | 熔断期间拒绝请求 |
| `pay_notify_failed` | 支付/退款回调处理失败（验签失败另计指标，不告警） |
| `db_down` | `/api/ready` 数据库检查失败 |
| `orders_stale` | 巡检发现长时间未支付订单 |
| `orders_missing_entitlement` | 已支付/已履约订单没有有效权益 |
| `quota_reservation_stale` | 额度预扣超过 10 分钟未结算 |
| `maintenance_query_failed` | 巡检查询失败（表缺失/连接问题） |
| `job_failed` | 定时任务抛异常 |

## 5. 对账与巡检

`server/src/jobs/reconcile.js` 每 10 分钟运行：

1. `orders.reconcile()`：paying 超过 5 分钟主动查单；超过 2 小时关单（原有逻辑）。
2. `maintenance.runIntegrityChecks()`：只读巡检，不自动改订单。
   - 超过 10 分钟仍 `created/paying` 的订单 → 查单/关单提示；
   - `paid/fulfilled` 但无有效 `entitlements` → 告警（发放失败或退款回收异常）；
   - `quota_ledgers.status='reserved'` 超过 10 分钟 → 告警（commit/refund 中断）。
3. `deletions.purgeExpired(20)`：注销到期清理（原有逻辑）。

**不自动补发权益、不自动改金额**：涉及钱的操作必须人工确认；巡检只负责让人知道。

## 6. 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `AI_CIRCUIT_THRESHOLD` | 5 | 连续失败阈值 |
| `AI_CIRCUIT_COOLDOWN_MS` | 60000 | 熔断冷却 |
| `ALERT_WEBHOOK_URL` | 空 | 告警 webhook；空则只写日志 |
| `ALERT_MIN_INTERVAL_MS` | 300000 | 同 key 告警最小间隔 |
| `METRICS_TOKEN` | 空 | 指标接口令牌；空则 404 |
| `READINESS_TIMEOUT_MS` | 2000 | 就绪检查超时 |

## 7. 上线后的排障顺序

1. `/api/health` 不通 → 进程挂了/端口错，先看容器重启与启动日志。
2. `/api/health` 通、`/api/ready` 503 → 数据库连接、迁移未执行或连接池耗尽。
3. `/api/metrics` 看 `ai_error_total`/`ai_timeout_total`/`ai_circuit_rejected_total`：
   - 熔断打开 → 检查 DSH 地址/Key/限流，或调大冷却；
   - 只有超时 → 看 `retryAfterMs` 与上游延迟，必要时下调 `AI_TOTAL_MS`。
4. 支付成功率下降 → 看 `pay_notify_failed_total`、`payment_notifies` 表与商户平台回调记录；`orders_stale` 告警说明有掉单。
5. `orders_missing_entitlement` → 用订单号人工核对 `entitlements`，确认后再补发；不要直接改库绕过状态机。

## 8. 测试与验证

- 单测：`test/circuit.test.js`（5）、`test/metrics.test.js`（3）、`test/alerts.test.js`（3）、`test/reconcile.test.js`（4）；服务端合计 **15 个文件 / 74 条**通过。
- 冒烟：`server/scripts/smoke-observability.js`，本机 3006 端口 8/8 通过（健康、就绪 503、指标 404/401/200、AI 401）。
- 小程序：`validate.js` OK 55 JS / 31 JSON / 29 WXML / 19 pages；页面冒烟 19/19；迁移校验 12 迁移 / 42 表。

## 9. 已知限制

- 全部指标与告警在**单进程内存**里：多实例部署时每个实例各算各的，需要网关聚合或接云监控；重启即清零。
- 告警没有重试队列与值班升级，webhook 失败只写日志；正式运营需接告警平台。
- 熔断只覆盖 AI 上游，支付/数据库没有自动熔断开关；支付入口关闭仍靠改配置/下架商品。
- 巡检查询失败会告警，但不会阻断主业务；缺表时可能持续告警（需先执行迁移）。
- 未接真实 MySQL/DSH/微信支付，熔断与巡检只在单测和 mock 冒烟中验证。

## 10. 相关文件

- 指标：`server/src/lib/metrics.js`
- 熔断：`server/src/lib/circuit.js`、`server/src/lib/ai-breaker.js`
- 告警：`server/src/lib/alerts.js`
- 巡检：`server/src/lib/reconcile.js`、`server/src/services/maintenance.js`、`server/src/jobs/reconcile.js`
- 接口：`server/src/app.js`
- AI 接线：`server/src/routes/ai.routes.js`
- 支付接线：`server/src/routes/pay.routes.js`
- 测试：`server/test/{circuit,metrics,alerts,reconcile}.test.js`
- 冒烟：`server/scripts/smoke-observability.js`
