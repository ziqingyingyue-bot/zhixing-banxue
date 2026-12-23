# 07 · 红色知识日记 & 红色书库（导读版）产品方案 v1.0

> 定位：**学习型内容产品，不是资讯产品**。两个模块共享一套「来源—摘录—审核」内容中台，卡片与书都是「被解释的对象」，AI 只是解释器，不生产史实。
> 与既有文档关系：页面路由沿用 `03-page-list.md` 22 路由（本期不新增页面，红色学习报告以半屏面板承载，V2 可拆页）；内容表以本文 §3 为准，`06-database-schema.md` 的 31 表为业务表，红色模块新增 5 张内容表由 migration `007_red_cards.sql` 合并。

## 1. 信息架构

### 1.1 红色知识日记

```
日报（Tab 3）
├─ 今日卡片（默认，按日期取卡，无「最新/热点」位）
│  ├─ 卡片详情
│  │  ├─ 收藏
│  │  ├─ 打卡（印章动效）
│  │  ├─ AI 小问答（弹窗，仅据卡片资料）
│  │  ├─ AI 深度解读（增值，半屏）
│  │  ├─ 心得编辑（本地保存；云同步为增值）
│  │  └─ 受控模板漫画（增值，预览 1 张）
│  └─ 分享（学习成果卡）
├─ 日历回看（近 7 天免费；更早为增值，锁定态可看标题）
├─ 主题合集（列表 + 详情，前 3 张预览）
└─ 我的红色日记（Tab 内入口）
   ├─ 收藏
   ├─ 我的心得（本地/云端标识）
   ├─ 打卡记录 + 连续天数
   └─ 红色学习报告（增值，半屏）
```

关键流程：
- **首次进入**：静默 openid → 拉今日卡 → 无需授权即可读、可打卡（本地）、可问 3 次 AI 小问答。
- **打卡**：本地先落库（断网可打），联网后同步；同一天幂等。
- **解锁**：锁定内容展示「标题 + 前 80 字 + 来源」，点击出权益说明，不弹强制付费墙。
- **AI 小问答**：从卡片底部入口打开弹窗，只带当前卡片 id，BFF 按 id 取正文，不信任客户端回传。

### 1.2 红色书库（导读版）

```
书库（Tab 4）
├─ 书库首页
│  ├─ 分类（党史/人物/理论/文学/地方史…）
│  ├─ 主题书单入口
│  └─ 今日推荐（按编辑排期，不按时间倒序）
├─ 书籍详情
│  ├─ 元数据（书名/作者/出版社/年份/分类/简介）
│  ├─ 目录（仅标题层级）
│  ├─ 经典段落摘录（每条带来源、页码/章节）
│  ├─ 历史背景导读（人工撰写，标注「背景说明」）
│  ├─ AI 导读问答（免费每日限次）
│  ├─ AI 脉络梳理（增值，半屏）
│  ├─ 收藏 / 加入书架
│  └─ 笔记（本机草稿；云同步为增值）
├─ 主题书单 / 阅读路径
│  ├─ 书单详情（按路径 step 排序）
│  └─ 一键加入书架
└─ 我的书库（Tab 内入口）
   ├─ 在读 / 想读 / 读完
   ├─ 我的笔记
   └─ 红色书库学习报告（增值，半屏）
```

关键流程：
- **导读问答**：只发送 `book_id + 问题`，BFF 取元数据、目录、摘录拼上下文（≤5000 字），不发送全文（本来也没有）。
- **摘录来源**：每条摘录必须可点开来源卡（书名 + 版本 + 页码/章节 + 核验人）。
- **笔记**：本地草稿 → 登录后可开启云同步（增值），未开启时明确标识「仅本机」。

### 1.3 页面清单（沿用既有路由）

| 页 | 路由 | 免费能力 | 增值能力 |
|---|---|---|---|
| 日记首页 | pages/diary/index | 今日卡、打卡、收藏 | — |
| 卡片详情 | subpkg-diary/pages/detail/detail | 阅读、3 次/天 AI 小问答 | 深度解读、漫画、云同步 |
| 日历回看 | subpkg-diary/pages/calendar/calendar | 近 7 天 | 全部历史 |
| 主题合集 | subpkg-diary/pages/topic/topic | 前 3 张预览 | 全部合集 |
| 心得编辑 | subpkg-diary/pages/note/note | 本地保存 | 云同步 |
| 我的红色日记 | subpkg-diary/pages/mine/mine | 收藏、本地心得、打卡 | 报告、云同步 |
| 书库首页 | pages/library/index | 浏览、分类、书单 | — |
| 书籍详情 | subpkg-library/pages/book/book | 元数据、目录、摘录、5 次/天导读 | 脉络梳理、云同步笔记 |
| 书单/路径 | subpkg-library/pages/list/list | 查看书单 | 阅读路径解锁 |
| 我的书库 | subpkg-library/pages/mine/mine | 书架、本地笔记 | 报告、云同步 |
| 协议中心 | subpkg-legal/pages/doc/doc | 来源说明、内容规范 | — |

## 2. 免费 / 增值权益矩阵

| 能力 | 游客 | 正式账号（免费） | 会员 / 次数包 | 说明 |
|---|---|---|---|---|
| 今日卡片 | ✓ | ✓ | ✓ | 无「最新/热点」排序 |
| 近 7 天回看 | ✓ | ✓ | ✓ | 7 天含今天 |
| 7 天以上历史 | ✗ | ✗ | ✓ | 锁定态显示标题，不显示正文 |
| 日历月视图（近 7 天） | ✓ | ✓ | ✓ | 更早日期灰置 |
| 打卡 / 连续天数 | ✓ | ✓ | ✓ | 断签不清零 |
| 收藏 | ✓ | ✓ | ✓ | — |
| 心得编辑（本地） | ✓ | ✓ | ✓ | 本地草稿永不过期 |
| 心得云同步 | ✗ | ✗ | ✓ | 未开启时明确「仅本机」 |
| 主题合集 | 前 3 张预览 | 前 3 张预览 | ✓ 全部 | 不弹硬墙 |
| AI 小问答 | 3 次/天 | 3 次/天 | 30 次/天 | 仅据卡片资料 |
| AI 深度解读 | ✗ | ✗ | ✓（3 次/天） | 会员权益 + 限次 |
| 受控模板漫画 | 预览 1 张 | 预览 1 张 | ✓ | 模板内生成，人工复核 |
| 红色学习报告 | ✗ | ✗ | ✓（1 次/周） | 半屏面板 |
| 书库浏览 / 分类 | ✓ | ✓ | ✓ | — |
| 书籍详情（元数据/目录/摘录/来源） | ✓ | ✓ | ✓ | 无全文、无音频 |
| 基础收藏 / 书架 | ✓ | ✓ | ✓ | — |
| AI 导读问答 | 5 次/天 | 5 次/天 | 50 次/天 | 仅据摘录与元数据 |
| AI 脉络梳理 | ✗ | ✗ | ✓（3 次/天） | 仅据目录与摘录 |
| 主题阅读路径 | 查看书单 | 查看书单 | ✓ 路径解锁 | — |
| 笔记云同步 | ✗ | ✗ | ✓ | 本地笔记始终可用 |
| 红色书库学习报告 | ✗ | ✗ | ✓（1 次/周） | 半屏面板 |
| 数据导出 | ✗ | ✓ | ✓ | 正式账号权益 |

边界规则：
1. **不硬墙**：任何锁定内容都先展示可读部分（标题/摘要/首条摘录/首张漫画），再给权益说明。
2. **到期降级**：会员到期回到免费边界，本地已缓存内容仍可看 7 天，之后按免费规则。
3. **iOS**：不展示价格与购买按钮，展示「iOS 端暂不支持购买，可在微信安卓端或网页端开通」。
4. **未成年**：购买前需监护人确认；红色内容对未成年同样开放，但笔记公开需审核（本期不做公开）。
5. **计数口径**：AI 次数按功能维度独立计量（`quotas.feature`），不互相挪用；频控（5 次/分）照常生效。

## 3. 内容库字段设计

新增 5 张表：`content_sources`、`card_topics`、`card_topic_items`、`card_comics`、`content_reviews`；扩展 3 张：`daily_cards`、`red_books`、`book_excerpts`。

### 3.1 来源表

```sql
CREATE TABLE content_sources (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  source_type  ENUM('party_doc','newspaper','archive','website','book','ministry','other') NOT NULL,
  title        VARCHAR(255) NOT NULL COMMENT '文献/文章/书名',
  author       VARCHAR(128) DEFAULT NULL,
  publisher    VARCHAR(128) DEFAULT NULL,
  publish_date DATE DEFAULT NULL,
  edition      VARCHAR(64) DEFAULT NULL COMMENT '版次/卷期',
  isbn         VARCHAR(32) DEFAULT NULL,
  archive_no   VARCHAR(64) DEFAULT NULL COMMENT '档案号',
  url          VARCHAR(512) DEFAULT NULL,
  license_note VARCHAR(255) DEFAULT NULL COMMENT '授权/公开说明',
  verified_by  VARCHAR(64) DEFAULT NULL COMMENT '来源核验人',
  verified_at  DATETIME(3) DEFAULT NULL,
  status       ENUM('active','deprecated') NOT NULL DEFAULT 'active',
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_type (source_type, status),
  KEY idx_title (title)
) ENGINE=InnoDB COMMENT='统一来源库，卡片/书/摘录引用其 id';
```

### 3.2 卡片表（扩展）

```sql
ALTER TABLE daily_cards
  ADD COLUMN source_id BIGINT UNSIGNED DEFAULT NULL COMMENT 'content_sources.id' AFTER source_name,
  ADD COLUMN topic_ids JSON DEFAULT NULL COMMENT '所属主题',
  ADD COLUMN review_id BIGINT UNSIGNED DEFAULT NULL COMMENT '最近审核记录',
  ADD COLUMN comic_id BIGINT UNSIGNED DEFAULT NULL COMMENT '已审核漫画',
  ADD COLUMN ai_interpretation TEXT DEFAULT NULL COMMENT '预生成深度解读（已审核）',
  ADD COLUMN free_days TINYINT NOT NULL DEFAULT 7 COMMENT '免费回看天数';

-- 已有：id, card_date, title, summary, body, period, tags, image_template, accent,
--       source_name, source_url, source_note, verifier, verified_at, status, published_at
```

约束：`status='published'` 必须满足 `source_id IS NOT NULL AND verified_at IS NOT NULL AND review_id IS NOT NULL`（应用层 + 定时任务校验）。

### 3.3 主题合集

```sql
CREATE TABLE card_topics (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title       VARCHAR(64) NOT NULL,
  subtitle    VARCHAR(128) DEFAULT NULL,
  description VARCHAR(255) DEFAULT NULL,
  cover_url   VARCHAR(512) DEFAULT NULL,
  sort        INT NOT NULL DEFAULT 0,
  status      ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
  publish_at  DATETIME(3) DEFAULT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_status (status, sort)
) ENGINE=InnoDB COMMENT='主题合集';

CREATE TABLE card_topic_items (
  id       BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  topic_id BIGINT UNSIGNED NOT NULL,
  card_id  BIGINT UNSIGNED NOT NULL,
  sort     INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uk_item (topic_id, card_id),
  KEY idx_card (card_id)
) ENGINE=InnoDB;
```

### 3.4 受控漫画

```sql
CREATE TABLE card_comics (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  card_id          BIGINT UNSIGNED NOT NULL,
  template_id      VARCHAR(32) NOT NULL COMMENT 't1-t6，服务端定义',
  template_version SMALLINT NOT NULL DEFAULT 1,
  params           JSON NOT NULL COMMENT '槽位参数，非自由 prompt',
  asset_url        VARCHAR(512) NOT NULL,
  ai_assisted      TINYINT NOT NULL DEFAULT 1 COMMENT 'AI 辅助标识',
  review_status    ENUM('draft','reviewing','approved','rejected') NOT NULL DEFAULT 'draft',
  review_id        BIGINT UNSIGNED DEFAULT NULL,
  created_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_card (card_id, review_status)
) ENGINE=InnoDB COMMENT='模板生成，人工复核后展示；无用户自由输入字段';
```

### 3.5 书籍表（扩展）

```sql
ALTER TABLE red_books
  ADD COLUMN source_id BIGINT UNSIGNED DEFAULT NULL AFTER source_name,
  ADD COLUMN review_id BIGINT UNSIGNED DEFAULT NULL,
  ADD COLUMN background_note TEXT DEFAULT NULL COMMENT '历史背景导读（人工）',
  ADD COLUMN background_source_id BIGINT UNSIGNED DEFAULT NULL;

-- 已有：title, author, publisher, publish_year, category, theme_tags, intro,
--       cover_url, source_name, source_url, source_note, verifier, verified_at, status
```

### 3.6 摘录表（扩展）

```sql
ALTER TABLE book_excerpts
  ADD COLUMN source_id BIGINT UNSIGNED DEFAULT NULL COMMENT '摘录出处',
  ADD COLUMN chapter_ref VARCHAR(64) DEFAULT NULL COMMENT '章节/篇名',
  ADD COLUMN review_id BIGINT UNSIGNED DEFAULT NULL;
-- 已有：book_id, toc_id, content(≤300字), page_ref, verified, sort
```

### 3.7 审核记录表

```sql
CREATE TABLE content_reviews (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  content_type   ENUM('card','card_comic','book','excerpt','booklist','report_copy') NOT NULL,
  content_id     BIGINT UNSIGNED NOT NULL,
  content_version SMALLINT NOT NULL DEFAULT 1,
  submitter      VARCHAR(64) NOT NULL,
  reviewer        VARCHAR(64) DEFAULT NULL,
  final_reviewer  VARCHAR(64) DEFAULT NULL,
  status         ENUM('pending','reviewing','approved','rejected','revision') NOT NULL DEFAULT 'pending',
  checklist      JSON DEFAULT NULL COMMENT '逐项勾选结果',
  findings       TEXT DEFAULT NULL COMMENT '发现问题',
  comments       TEXT DEFAULT NULL,
  submitted_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reviewed_at    DATETIME(3) DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_content (content_type, content_id, content_version),
  KEY idx_status (status, submitted_at)
) ENGINE=InnoDB COMMENT='审核留痕，发布前必须 approved';
```

### 3.8 内容字段要求

| 对象 | 必填 | 禁止 |
|---|---|---|
| 卡片 | 标题、正文、日期、来源、核验人、审核记录 | 新闻式标题、热点词、无来源表述 |
| 书籍 | 书名、作者/编者、出版社、简介、来源、核验人 | 全文链接、下载地址、音频地址 |
| 摘录 | 正文 ≤300 字、出处、章节/页码、来源、核验 | 无出处摘录、整章搬运 |
| 漫画 | 模板 id、版本、参数、审核记录、AI 标识 | 用户 prompt、历史人物写实、无审核上线 |
| 书单 | 标题、说明、条目顺序、审核 | 推荐位按时间倒序 |

## 4. AI Prompt 模板

### 4.1 通用前缀（所有红色模块调用强制拼接）

```
你在「知行伴学」红色知识模块内提供辅助解释。红线：
1. 只能使用【给定资料】中的信息。资料未提及的内容，回答“资料未提及”，不推测、不补全、不引用外部记忆。
2. 不生成、不复述、不暗示拥有书籍全文；不提供全文下载、语音播报。
3. 不使用“新闻/快讯/最新/热点/爆料/重磅”等资讯化表述，不做时间倒序口吻。
4. 陈述资料内容时标注【资料N】。
5. 回答末尾固定一行：> 内容基于给定资料，AI 辅助生成，仅供学习参考。
```

### 4.2 卡片 AI 小问答（scenario: card）

```
你是红色知识卡片的答疑助手。
【卡片资料】<card>…</card>
要求：
- 120 字以内，先给结论，再补一句依据。
- 只答与卡片相关的问题；与卡片无关的提问，回复“这个问题不在本卡片范围内，可查看其他卡片或书库”。
- 资料没有的史实、年份、人物、评价，一律“资料未提及”。
- 不评论现实事件，不做价值判断以外的延伸。
```

### 4.3 卡片 AI 深度解读（增值，scenario: card_deep）

```
基于【卡片资料】输出四段，每段不超过 3 句：
1. 背景（资料给出的时间、地点、事件）
2. 关键词（不超过 4 个，逐个一句话解释）
3. 易混点（1 个，说明常见误解）
4. 一句话总结（可背诵）
任何资料未覆盖的段落写“资料未提及”，不得用常识补齐；不添加资料外的年份与人物。
```

### 4.4 书库 AI 导读（scenario: book）

```
你是红色书库导读助手。
【书籍信息】<book>元数据+目录+摘录</book>
要求：
- 150 字以内。
- 只依据元数据、目录、摘录回答；摘录未覆盖 → “该书摘录未提及”，并建议查看目录对应章节。
- 可补充时代背景，但必须单独成句并标注“背景说明（非原文）”。
- 禁止出现“全书/原文写道/第X页写着……”式的具体内容引用；页码只能出现在来源标注中。
- 不评价作者生平细节，不编造出版信息。
```

### 4.5 AI 脉络梳理（增值，scenario: book_thread）

```
依据【目录+摘录】梳理该书主题脉络，输出 3-5 个节点，每节点一行：
「节点：一句概括（【资料N】）」
- 节点必须有资料编号；资料不足的节点写“资料未覆盖”，不得补全。
- 不输出时间线以外的评价；不合并资料外的历史事件。
```

### 4.6 红色学习报告（增值，scenario: red_report）

```
依据【统计数据】写一段不超过 150 字的总结：
- 覆盖：阅读卡片数、连续打卡、心得数、读完书目；数字必须来自统计，不得虚构。
- 只描述事实，不排名、不比较他人、不制造焦虑。
- 末尾给 1 条可执行建议（如“下周试着读完一本并写 100 字心得”）。
```

### 4.7 越界与失败兜底

| 情况 | 处理 |
|---|---|
| 无资料命中 | 固定回复「资料未提及」，不调模型（省成本、防编造） |
| 模型输出含外部实体 | 正则/实体表比对资料，命中则整段替换为「资料未提及」 |
| 模型输出资讯化词汇 | 词表过滤 + 重写一次，仍命中则返回固定话术 |
| 流式中断 | 保留已输出内容，提示「继续」，续写时禁止重复 |
| AI 不可用 | 回退到人工撰写的「导读要点」字段（卡片/书均需预置 3 条） |

## 5. 内容审核与人工复核流程

### 5.1 角色

| 角色 | 权限 |
|---|---|
| 内容编辑 | 录入卡片/书/摘录，提交审核，不可发布 |
| 一审（事实） | 核对来源、史实、引文，可驳回 |
| 二审（合规/表述） | 核对表述、图片、版权、未成年适宜性，可驳回 |
| 终审 | 发布/下线，处理举报 |
| 运营 | 主题、书单、排期 |

### 5.2 流程

```
编辑录入 → 来源登记(content_sources) → 自检清单 → 提交
  → 一审(事实/来源) ──驳回──→ 修订(version+1) → 重新提交
  → 二审(表述/合规/图) ──驳回──→ 同上
  → 终审发布(status=published, review_id 绑定)
发布后：每周抽检 10%；举报/纠错 → 24h 内下线 → 复审
```

SLA：卡片 24 小时；书籍与摘录 3 个工作日；漫画 24 小时；报告文案 24 小时。

### 5.3 审核检查清单

| 对象 | 检查项 |
|---|---|
| 卡片 | 来源可核验；史实与引文一致；无新闻化表述；无未经核实的评价；配图与内容相符；未成年适宜 |
| 书籍 | 出版信息准确；简介无夸大；目录与版本一致；来源合规 |
| 摘录 | 与原文逐字一致；≤300 字；出处到章节/页码；无整章搬运 |
| 漫画 | 模板与参数合规；无历史人物写实肖像；无戏谑/娱乐化；AI 辅助标识；内容与卡片一致 |
| 书单 | 排序有依据；无商业软广；主题与书目匹配 |

### 5.4 漫画专项

1. 模板由服务端维护（t1-t6），每套模板有固定 prompt 结构与槽位 schema，**客户端无 prompt 输入口**。
2. 生成 3 个候选 → 编辑挑选 → 人工复核（内容/肖像/文字）→ 打「AI 辅助生成」标识 → 上线。
3. 文字气泡由模板固定文案槽位填充，禁止模型自由发挥对白。
4. 每张漫画保留 `params` 与 `review_id`，可追溯。

### 5.5 下线与纠错

- 一键 `archived` + 清缓存 + 客户端降级为「内容维护中」。
- 举报入口在卡片详情与书籍详情底部；48 小时内响应。
- 错误更正后重新走审核，旧版本留痕。

## 6. 页面级状态设计

| 页面 | 加载 | 空 | 错误 | 断网 | 缓存 |
|---|---|---|---|---|---|
| 日记首页 | 卡片骨架（4:5 占位 + 2 行文字） | 「今日卡片准备中」+ 近 7 天入口 | 「卡片加载失败」+ 重试 + 显示缓存卡 | 显示缓存卡 + 「离线」角标；打卡入本地队列 | 上次卡片 + 更新时间 |
| 卡片详情 | 内容骨架 | 「该卡片已下线」+ 返回 | 重试；AI 入口置灰 | 正文可读（缓存）；AI 小问答提示「联网后可问」 | 正文 + 来源 |
| 日历回看 | 月历骨架 | 「本月还没有打卡」+ 去打卡 | 重试 | 显示本地打卡记录 | 最近一次月视图 |
| 主题合集 | 列表骨架 | 「暂无合集」 | 重试 | 缓存列表 | 列表缓存 |
| 合集详情 | 骨架 | 「合集整理中」 | 重试 | 缓存 | — |
| 心得编辑 | 无 | 空输入 + 引导句 | 保存失败 toast + 重试 | 本地保存成功提示「已存本机」 | 草稿自动保存 |
| 我的红色日记 | 骨架 | 「还没有收藏和心得」+ 引导 | 重试 | 本地数据可看 | 本地优先 |
| 书库首页 | 书封骨架 | 「书目整理中」 | 重试 | 缓存书目 | 列表缓存 |
| 书籍详情 | 骨架 | 「该书目信息维护中」 | 重试 | 元数据与摘录可读；AI 置灰 | 详情缓存 |
| 书单/路径 | 骨架 | 「该书单暂无书目」 | 重试 | 缓存 | — |
| 我的书库 | 骨架 | 「书架还是空的」+ 去书库 | 重试 | 本地书架 | 本地优先 |
| 笔记半屏 | 无 | 空输入 | 保存失败重试 | 「仅存本机」提示 | 草稿 |
| 锁态（付费边界） | — | — | — | — | 显示标题+摘要+来源+解锁说明，不强制跳转 |

统一规则：
- 任何 AI 区域失败都不阻塞正文阅读。
- 断网时写操作进队列（打卡、心得、笔记），联网后按序同步，失败三次提示手动重试。
- 缓存展示必须带「缓存于 {时间}」标识，避免用户误以为实时。

## 7. 验收清单

| # | 项 | 通过标准 |
|---|---|---|
| 1 | 无新闻化表述 | 全站文案 + 内容词表扫描：新闻/快讯/最新/热点/爆料 命中 0 |
| 2 | 来源标注完整 | 每张卡片、每条摘录都有可点开的来源卡（名称+出处+核验人） |
| 3 | AI 不编造史实 | 10 条越界提问（卡片外/书外/人物细节）全部回复「资料未提及」 |
| 4 | 无全文阅读器 | 路由、组件、接口无全文正文/下载/音频字段与入口 |
| 5 | 免费边界 | 游客/免费/会员/到期 四态矩阵逐项验证：7 天内外、AI 次数、漫画、报告 |
| 6 | 权益不硬墙 | 锁定内容均展示预览 + 说明，无强制跳转支付 |
| 7 | 漫画合规 | 无自由 prompt 入口；每张有 AI 辅助标识与审核记录 |
| 8 | 审核留痕 | 每条内容可追溯到审核记录与版本 |
| 9 | 断网可用 | 缓存卡片/书目可读；打卡、心得本地落库并恢复同步 |
| 10 | 打卡幂等 | 同日重复打卡不重复计数 |
| 11 | 心得归属 | 未登录显示「仅本机」；开启云同步后跨设备可见 |
| 12 | 到期降级 | 会员到期后内容回落到免费边界，缓存 7 天内仍可看 |
| 13 | iOS 支付 | iOS 端不出现购买按钮与价格，仅有说明 |
| 14 | 报告数字 | 报告内所有数字与统计接口一致 |
| 15 | 内容种子 | 20 张卡片、10 本书、每书 ≥5 条摘录可演示 |

## 8. 待确认

1. 会员是否**包含**全部红色权益（当前按「包含」设计：月卡 19 元含全部红色增值项 + AI 额度）。
2. 审核人是否由你方担任（当前按 2 名审核 + 1 名终审设计）。
3. 「红色学习报告」是否接受半屏承载（否则新增 1 个路由）。

## 9. 实现状态（v0.5.0）

已按本方案落地 B3 六页：`pages/diary/index`、`subpkg-diary/pages/{detail,calendar,topic,note,mine}`；公共组件 `components/source-card`；本地服务 `services/red.js` + `mock/redcontent.js` + `mock/red.mock.js`。

与设计的差异（均为当前阶段的取舍）：

| 项 | 设计 | 当前实现 |
|---|---|---|
| 内容源 | MySQL `daily_cards` 等表 + 内容后台 | 20 张卡片 / 6 个主题的本地快照；服务端由 `server/scripts/sync-red-content.js` 生成 `server/src/content/red-cards.json`，AI 只读该快照 |
| 卡片问答权益 | 未单列 | 新增 `red_qa`（免费 3 次/天、会员 30 次/天）；`card` 场景 → `red_qa`，`card_deep` → `red_deep` |
| AI 资料注入 | 服务端按 `card_id` 取资料 | 已实现：`server/src/content/cards.js#buildContext`，客户端 context 一律忽略；资料不足统一「资料未提及」 |
| 深度解读 | 会员权益 | 会员可进；非会员文案展示「会员可看深度解读」，不跳转支付 |
| 模板漫画 | 受控模板 + 人工复核 + AI 标识 | 仅有模板占位与「模板配图 · 人工复核」标识，未接图片生成；无自由 prompt 入口 |
| 云同步 | 正式账号 + 会员 | 未接同步接口；心得/收藏/打卡存本机，页面对未绑定用户显示「仅本机」 |
| 审核流 | editor→r1→r2→final 留痕 | 仅文档与字段设计，未做运营后台 |

验收清单（§7）当前可演示项：#1 无新闻化表述、#2 来源标注、#4 无全文阅读器、#5 免费边界（7 天 / AI 次数 / 报告）、#6 权益不硬墙、#10 打卡幂等、#13 iOS 支付、#14 报告数字。待运营后台/真机：#3 越界提问批量回归、#7 漫画复核、#8 审核留痕、#9 断网写队列、#11 跨设备同步、#12 到期降级、#15 书库种子（随 B4）。

## 10. 书库实现状态（v0.6.0）

书库四页已落地：`pages/library/index`（主包 Tab）、`subpkg-library/pages/book/book`（详情 + 导读 + 笔记半屏）、`subpkg-library/pages/list/list`（书单/阅读路径，双模式）、`subpkg-library/pages/mine/mine`（我的书库）；本地服务 `services/library.js`，内容快照 `mock/books.js`（10 本、3 个书单、每本 5 条摘录），AI 文案 `mock/library.mock.js`。

| 项 | 设计 | 当前实现 |
|---|---|---|
| 内容源 | `red_books / book_toc / book_excerpts` + 后台 | 本地快照；服务端 `scripts/sync-books.js` 生成 `server/src/content/books.json`，AI 只读该快照 |
| 免费边界 | 浏览/目录/摘录免费，导读限次，路径/报告/云端笔记为会员 | 导读 5 次/天（会员 50）；脉络梳理仅会员 3 次/天；阅读路径详情对非会员显示锁定节点，不硬跳支付 |
| AI 注入 | 服务端按 `book_id` 取资料 | `book` / `book_thread` 场景，服务端组装元数据+目录+摘录（≤5000 字），客户端 context 忽略 |
| 摘录 | 逐条来源、≤300 字、人工复核 | 每条带章节与统一 source 卡；文案标注「要点转述（演示数据），非逐字引用」；无逐条审核留痕表 |
| 笔记 | 会员云同步 | 本地 `zx_book_notes_v1`，300 字；未绑定手机号提示「仅本机」 |
| 阅读路径 | 按书单顺序 + 进度 | 书单节点顺序与锁定态已做；进度只存本机，无服务端同步 |
| 全文/音频 | 禁止 | 无全文、下载、朗读入口；越界提问统一「资料未提及」 |

**演示路径**：书库 → 任一本书 → 加入书架 → 看目录/摘录/来源 → 导读提问（mock） → 会员态看脉络梳理 → 书单 → 我的书库看状态与笔记。
