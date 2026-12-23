# 14 · 本地数据库接入（MySQL 8.4 实库）

> 目标：把 migrations 001~012 真正跑起来，让服务端从「静态校验通过」变成「实库可读写」。
> 结论：**42 张表已在 MySQL 8.4.0 实库创建并验证**；端到端冒烟 15 项全过（登录 → 绑定手机号 → 下单 → 模拟支付 → 权益发放 → 云同步 → 退款 → 权益回收 → 邀请码）。
> 实库一跑，立刻暴露 5 个静态校验发现不了的缺陷，见第 5 节。

## 1. 本机实例形态

免安装、免管理员、不注册 Windows 服务，删目录即卸载。

| 项 | 位置 / 值 |
| --- | --- |
| 程序目录 | `%LOCALAPPDATA%\Programs\mysql-8.4.0-winx64\mysql-8.4.0-winx64` |
| 配置文件 | `%LOCALAPPDATA%\MySQL\my.ini` |
| 数据目录 | `%LOCALAPPDATA%\MySQL\data` |
| 监听 | `127.0.0.1:3306`（仅本机，不对外） |
| 账号 | `root` / 空密码（仅本地开发，生产必须改） |
| 字符集 | `utf8mb4` / `utf8mb4_0900_ai_ci` |
| 时区 | `+08:00`（与 `src/db.js` 的 `timezone` 一致） |

路径可用环境变量覆盖：`MYSQL_HOME`、`MYSQL_INI`、`MYSQL_DATA_DIR`，端口取 `DB_PORT`（默认 3306）。

> 实例不会开机自启。重启电脑后先 `npm run db start`，`/api/ready` 才会返回 200。

## 2. 一条命令管理

```bash
cd server
npm run db status     # 版本、端口、字符集、库是否存在、表数量（期望 42）
npm run db init       # 首次：初始化数据目录 + 建库 zhixing_banxue
npm run db start      # 启动 mysqld
npm run db stop       # 停止
npm run db migrate    # 执行 migrations/*.sql
npm run db check      # 实库校验（表 / 列 / 字符集 / 种子数据）
npm run db dump       # 导出交付用快照 server/db/zhixing_banxue.sql
```

等价的 PowerShell 直调（不经过 npm）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/db.ps1 status
```

服务端连接参数与 `src/config.js` 同源：`server/.env` 或环境变量 `DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME`。开发默认值（127.0.0.1:3306 / root / 空密码 / zhixing_banxue）无需 `.env` 即可连上。

### 2.1 交付快照 `server/db/zhixing_banxue.sql`

公开结构快照（仅保留结构，业务数据已移除），由 `npm run db dump`（`mysqldump --single-transaction --set-gtid-purged=OFF`）生成后清理；文件头部带生成时间与导入说明。私人使用时重新执行 `npm run db dump` 可导出自己本机的完整数据。

- **为什么是 SQL 而不是数据目录**：`%LOCALAPPDATA%\MySQL\data` 有 225 个文件、**210.7 MB** 的 InnoDB 二进制文件（`mysql.ibd`、`undo_001`、`#ib_16384_1.dblwr` 等），与版本、路径、实例强绑定，不能跨机器复用；SQL 转储 56 KB、纯文本、可 diff、可入库。
- **内容**：42 张业务表 + `schema_migrations`（12 条记录）+ 4 条种子商品；不含 `node_modules` 与任何用户数据。
- **导入**：`mysql -u root -p --default-character-set=utf8mb4 < server/db/zhixing_banxue.sql`；文件含 `CREATE DATABASE IF NOT EXISTS` 与逐表 `DROP TABLE IF EXISTS`，可重复导入。
- **已验证**：删库后导入 → `check:db` 报 `tables=42+1 columns=436 products=4 migrations=12`，`migrate --status` 显示 0 待执行，中文与 `utf8mb4` 无损坏。
- **与迁移的关系**：快照是「直接拿一份能用的库」的捷径；`db init + db migrate` 是「从迁移建结构」的正路。两条路二选一，不要混着用（混用也不会坏，dump 会重建表，但会丢掉已有数据）。

## 3. 校验手段（静态 + 实库，互补）

| 命令 | 依赖数据库 | 检查内容 |
| --- | --- | --- |
| `npm run check:migrations` | 否 | 迁移编号连续、MySQL 方言可解析、表/列与 services 查询一致 |
| `npm run migrate:status` | 是 | 版本表对账：已应用 / 待执行 / 校验和不一致，只读不写 |
| `npm run check:db` | 是 | information_schema 对账：42 张表齐全、无多建表、代码依赖列存在、表与列均为 utf8mb4、种子数据非空、版本表条数等于磁盘文件数 |

`check:migrations` 与 `check:db` 共用 `scripts/expected-schema.js` 里的同一份表/列清单，避免两处各写一遍后漂移。

实测输出：

```
OK MySQL 8.4.0 tables=42+1 columns=436 products=4 migrations=12 charset=utf8mb4/utf8mb4_0900_ai_ci
```

（`+1` 是 `schema_migrations` 版本表，不计入 42 张业务表。）

## 3.1 迁移版本表

`scripts/migrate.js` 维护 `schema_migrations`：`version` 主键、`filename`、`checksum`（文件 sha256，已归一化 BOM/CRLF）、`applied_at`、`duration_ms`。

- **只执行未应用的迁移**，已应用且校验和一致的直接跳过；`npm run migrate` 现在可安全重复执行。
- **校验和漂移即报错**：已执行的迁移文件被改动（校验和不一致）时拒绝继续，退出码 1；确需放行用 `--allow-drift`。
- **老库自动基线**：库里已有 42 张业务表但没有版本表时，只补记录、不重跑 SQL（否则 003 的种子商品会二次插入）；业务表数量不等于 42 时拒绝基线，要求人工加 `--baseline`。
- **`--status` 只读**：既不建表也不写记录，只打印计划。

> MySQL 的 DDL 隐式提交，单条迁移失败无法回滚，版本表只保证「不会重复执行」与「文件被改动能被发现」，不提供 down/rollback。

## 4. 端到端冒烟

```bash
cd server
npm run dev                 # 另开一个终端
node scripts/smoke-db.js    # 15 项断言，需真实 MySQL + 迁移已执行
```

覆盖：健康/就绪探针、静默登录、短信验证码、绑定手机号、商品列表、下单、模拟支付、会员权益生效、云同步上传/拉取、退款、权益回收、邀请码生成、指标接口鉴权。

每次执行使用新的 mock openid，可重复运行；会在库里留下一个正式账号与一条已退款订单（本地库，不影响演示）。

## 5. 实库暴露并已修复的 5 个缺陷

静态校验全部通过、`node --test` 全绿，但接上真实 MySQL 后按链路顺序逐个炸出来：

| # | 现象 | 根因 | 修复 |
| --- | --- | --- | --- |
| 1 | `POST /api/auth/login` 500，`Unknown column 'u.trial_ends_at'` | `services/users.js` 的 `USER_FIELDS` 里多了一个迁移从未创建、业务也没用的列 | 从 SELECT 列表删除（`users.js:15`） |
| 2 | 绑定手机号永远 `SMS_CODE_INVALID` | 发码时用随机 6 位写入 hash，却把 `devCode=123456` 返回给客户端；客户端拿到的码永远对不上 | mock 通道直接用 `SMS_DEV_CODE`（`auth.routes.js:84`） |
| 3 | 绑定手机号 500，`createCipheriv` 收到 `undefined` key | `encryptPhone/decryptPhone/hashPhone` 要求 `key`/`salt` 参数，**所有调用点都没传**；`PHONE_HASH_SALT` 被忽略，手机号 hash 一直用 `undefined` 当盐 | 底层兜底取 `config.phone.key/salt`，显式传参仍优先（`lib/crypto.js:9,14`） |
| 4 | 模拟支付/退款 500，SQL 语法错误在 `LIMIT 1` 附近 | `FOR UPDATE` 写在 `LIMIT` 之前，MySQL 要求 `LIMIT ... FOR UPDATE` | 4 处调整语序（`orders.js:172`、`quota.js:77,96`、`refunds.js:76`） |
| 5 | `POST /api/pay/mock-pay` 500，读 `req.body` 抛 TypeError | `/api/pay` 挂在 `express.json()` **之前**（回调要 raw body），mock-pay 路由没自带解析器，`req.body` 为 undefined | 该路由单独挂 `express.json()`（`pay.routes.js:86`） |

第 1、3、4 项说明：仅仅「字段清单写对了」并不等于能跑通，`check-migrations` 只核对手写清单里列出的列，代码里新增/遗留的列名它看不见——这也是第 3 节要保留实库校验的原因。

## 6. 复现与卸载

复现（全新机器）：

```powershell
# 1) 下载 portable MySQL 8.4.0 winx64 并解压到 %LOCALAPPDATA%\Programs\mysql-8.4.0-winx64
# 2) 写 %LOCALAPPDATA%\MySQL\my.ini（basedir/datadir/port/charset/collation/timezone）
cd server
npm run db init      # 初始化数据目录 + 建库
npm run db migrate   # 001~012
npm run check:db     # 期望 OK ... tables=42
npm run dev
node scripts/smoke-db.js
```

或者跳过迁移，直接导入交付快照：

```powershell
mysql -u root -p --default-character-set=utf8mb4 < server/db/zhixing_banxue.sql
```

卸载：`npm run db stop` → 删除 `%LOCALAPPDATA%\Programs\mysql-8.4.0-winx64` 与 `%LOCALAPPDATA%\MySQL` 两个目录即可，无注册表、无服务残留。

## 7. 残余风险

- 实例是**单机开发实例**：`root` 空密码、只监听 127.0.0.1、无备份策略，不能直接用于生产或云托管。
- 没有注册为 Windows 服务：重启后需手动 `npm run db start`；CI 里应改用 MySQL 服务容器。
- 版本表只保证「不重复执行」与「改动能被发现」：MySQL 的 DDL 隐式提交，单条迁移失败无法回滚，也没有 down 脚本。
- 云同步、注销、导出等路径已通过接口冒烟，但**并发与多实例**场景未压测（同步是记录级 LWW，多端并发修改仍可能丢并集，见 docs/12）。
