-- ============================================================
-- 行知伴学 · 数据库快照（由 scripts/db.ps1 dump 生成）
-- 生成时间：2026-11-24 18:06:33
-- 内容：库 zhixing_banxue 的结构快照（公开发布版已移除所有 INSERT 数据列）
--       保留表结构与索引；业务数据、账号、订单、令牌等内容均不在公开仓库中
-- 来源：MySQL 8.4.0，utf8mb4 / utf8mb4_0900_ai_ci，default-time-zone=+08:00
--
-- 导入：
--   mysql -u root -p --default-character-set=utf8mb4 < server/db/zhixing_banxue.sql
--   （含 CREATE DATABASE IF NOT EXISTS 与 DROP TABLE IF EXISTS，可重复导入）
--
-- 另一条路：不导入本文件，直接 npm run db init && npm run db migrate，
-- 由 migrations/001~012 建出等价结构。两条路二选一即可。
-- ============================================================
-- MySQL dump 10.13  Distrib 8.4.0, for Win64 (x86_64)
--
-- Host: 127.0.0.1    Database: zhixing_banxue
-- ------------------------------------------------------
-- Server version	8.4.0

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Current Database: `zhixing_banxue`
--

CREATE DATABASE /*!32312 IF NOT EXISTS*/ `zhixing_banxue` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;

USE `zhixing_banxue`;

--
-- Table structure for table `account_deletions`
--

DROP TABLE IF EXISTS `account_deletions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `account_deletions` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `status` enum('cooling','cancelled','done') NOT NULL DEFAULT 'cooling',
  `delete_after` datetime NOT NULL,
  `cancelled_at` datetime DEFAULT NULL,
  `done_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_openid_status` (`openid`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='账号注销申请与冷静期';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `account_deletions`
--

LOCK TABLES `account_deletions` WRITE;
/*!40000 ALTER TABLE `account_deletions` DISABLE KEYS */;
/*!40000 ALTER TABLE `account_deletions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ai_endpoint_config`
--

DROP TABLE IF EXISTS `ai_endpoint_config`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ai_endpoint_config` (
  `id` int unsigned NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name` varchar(64) NOT NULL DEFAULT 'default' COMMENT '配置名，单实例固定 default',
  `base_url` varchar(255) NOT NULL DEFAULT '' COMMENT 'OpenAI 兼容端点根地址，如 https://api.deepseek.com',
  `model` varchar(128) NOT NULL DEFAULT '' COMMENT '模型名，如 deepseek-chat',
  `path` varchar(128) NOT NULL DEFAULT '/v1/chat/completions' COMMENT '补全路径',
  `api_key_enc` varbinary(512) DEFAULT NULL COMMENT 'API Key 密文（AES-256-GCM：iv12+tag16+data）',
  `api_key_hint` varchar(32) NOT NULL DEFAULT '' COMMENT 'Key 掩码提示，如 sk-****abcd，仅用于前端回显',
  `temperature` decimal(3,2) NOT NULL DEFAULT '0.60' COMMENT '采样温度',
  `max_tokens` int unsigned NOT NULL DEFAULT '800' COMMENT '单次最大输出 token',
  `enabled` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1=启用真实上游，0=回落本地 mock 流',
  `last_ok_at` datetime DEFAULT NULL COMMENT '最近一次连接测试成功时间',
  `last_error` varchar(255) NOT NULL DEFAULT '' COMMENT '最近一次失败原因（脱敏，不含 Key）',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ai_endpoint_name` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='AI 端点配置（Key 加密存储）';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ai_endpoint_config`
--

LOCK TABLES `ai_endpoint_config` WRITE;
/*!40000 ALTER TABLE `ai_endpoint_config` DISABLE KEYS */;
/*!40000 ALTER TABLE `ai_endpoint_config` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ai_usage_logs`
--

DROP TABLE IF EXISTS `ai_usage_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ai_usage_logs` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `request_id` varchar(64) NOT NULL,
  `scenario` varchar(24) NOT NULL,
  `model` varchar(48) NOT NULL DEFAULT '',
  `tokens_in` int unsigned NOT NULL DEFAULT '0',
  `tokens_out` int unsigned NOT NULL DEFAULT '0',
  `latency_ms` int unsigned NOT NULL DEFAULT '0',
  `status` enum('ok','error','blocked','fallback') NOT NULL DEFAULT 'ok',
  `error_code` varchar(40) DEFAULT NULL,
  `quota_cost` tinyint unsigned NOT NULL DEFAULT '0',
  `input_hash` char(64) NOT NULL DEFAULT '',
  `input_len` int unsigned NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ai_usage_request` (`openid`,`request_id`),
  KEY `idx_ai_usage_openid_time` (`openid`,`created_at`),
  KEY `idx_ai_usage_status_time` (`status`,`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='AI 调用审计（不含原文）';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ai_usage_logs`
--

LOCK TABLES `ai_usage_logs` WRITE;
/*!40000 ALTER TABLE `ai_usage_logs` DISABLE KEYS */;
/*!40000 ALTER TABLE `ai_usage_logs` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `auth_tokens`
--

DROP TABLE IF EXISTS `auth_tokens`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `auth_tokens` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `token_hash` char(64) NOT NULL COMMENT 'sha256(token)，不存原文',
  `jti` varchar(40) DEFAULT NULL,
  `openid` varchar(64) NOT NULL,
  `device_id` varchar(64) DEFAULT NULL,
  `ip` varchar(45) DEFAULT NULL,
  `kind` enum('guest','user') NOT NULL DEFAULT 'guest',
  `expires_at` datetime(3) NOT NULL,
  `revoked_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_token_hash` (`token_hash`),
  UNIQUE KEY `uk_auth_jti` (`jti`),
  KEY `idx_openid` (`openid`,`expires_at`)
) ENGINE=InnoDB AUTO_INCREMENT=16 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='会话 token，支持吊销；010 追加 jti';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `auth_tokens`
--

LOCK TABLES `auth_tokens` WRITE;
/*!40000 ALTER TABLE `auth_tokens` DISABLE KEYS */;
/*!40000 ALTER TABLE `auth_tokens` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `book_excerpts`
--

DROP TABLE IF EXISTS `book_excerpts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `book_excerpts` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `book_id` bigint unsigned NOT NULL,
  `toc_id` bigint unsigned DEFAULT NULL,
  `content` text NOT NULL COMMENT '≤300 字',
  `chapter_ref` varchar(64) DEFAULT NULL COMMENT '章节/篇名',
  `page_ref` varchar(32) DEFAULT NULL,
  `source_id` bigint unsigned DEFAULT NULL COMMENT '摘录出处',
  `review_id` bigint unsigned DEFAULT NULL,
  `verified` tinyint NOT NULL DEFAULT '0',
  `sort` int NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_book` (`book_id`,`sort`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='摘录，导读的唯一正文依据';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `book_excerpts`
--

LOCK TABLES `book_excerpts` WRITE;
/*!40000 ALTER TABLE `book_excerpts` DISABLE KEYS */;
/*!40000 ALTER TABLE `book_excerpts` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `book_notes`
--

DROP TABLE IF EXISTS `book_notes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `book_notes` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `book_id` bigint unsigned NOT NULL,
  `content` text NOT NULL,
  `page_ref` varchar(32) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_openid` (`openid`,`created_at`),
  KEY `idx_book` (`book_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='书库笔记';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `book_notes`
--

LOCK TABLES `book_notes` WRITE;
/*!40000 ALTER TABLE `book_notes` DISABLE KEYS */;
/*!40000 ALTER TABLE `book_notes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `book_toc`
--

DROP TABLE IF EXISTS `book_toc`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `book_toc` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `book_id` bigint unsigned NOT NULL,
  `parent_id` bigint unsigned DEFAULT NULL,
  `title` varchar(128) NOT NULL,
  `level` tinyint NOT NULL DEFAULT '1',
  `sort` int NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_book` (`book_id`,`sort`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='目录，仅标题层级，无正文';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `book_toc`
--

LOCK TABLES `book_toc` WRITE;
/*!40000 ALTER TABLE `book_toc` DISABLE KEYS */;
/*!40000 ALTER TABLE `book_toc` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `booklist_items`
--

DROP TABLE IF EXISTS `booklist_items`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `booklist_items` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `booklist_id` bigint unsigned NOT NULL,
  `book_id` bigint unsigned NOT NULL,
  `sort` int NOT NULL DEFAULT '0',
  `step` tinyint DEFAULT NULL COMMENT '阅读路径的第几步',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_item` (`booklist_id`,`book_id`),
  KEY `idx_book` (`book_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='书单条目';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `booklist_items`
--

LOCK TABLES `booklist_items` WRITE;
/*!40000 ALTER TABLE `booklist_items` DISABLE KEYS */;
/*!40000 ALTER TABLE `booklist_items` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `booklists`
--

DROP TABLE IF EXISTS `booklists`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `booklists` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(64) NOT NULL,
  `theme` varchar(32) DEFAULT NULL,
  `description` varchar(255) DEFAULT NULL,
  `cover_url` varchar(512) DEFAULT NULL,
  `kind` enum('list','path') NOT NULL DEFAULT 'list',
  `status` enum('draft','published','archived') NOT NULL DEFAULT 'draft',
  `sort` int NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`,`sort`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='主题书单 / 阅读路径';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `booklists`
--

LOCK TABLES `booklists` WRITE;
/*!40000 ALTER TABLE `booklists` DISABLE KEYS */;
/*!40000 ALTER TABLE `booklists` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `bookshelf`
--

DROP TABLE IF EXISTS `bookshelf`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `bookshelf` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `book_id` bigint unsigned NOT NULL,
  `status` enum('unread','reading','finished') NOT NULL DEFAULT 'unread',
  `progress` tinyint NOT NULL DEFAULT '0' COMMENT '自评进度 0-100',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_openid_book` (`openid`,`book_id`),
  KEY `idx_openid` (`openid`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='我的书库';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `bookshelf`
--

LOCK TABLES `bookshelf` WRITE;
/*!40000 ALTER TABLE `bookshelf` DISABLE KEYS */;
/*!40000 ALTER TABLE `bookshelf` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `card_comics`
--

DROP TABLE IF EXISTS `card_comics`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `card_comics` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `card_id` bigint unsigned NOT NULL,
  `template_id` varchar(32) NOT NULL COMMENT 't1-t6，服务端定义',
  `template_version` smallint NOT NULL DEFAULT '1',
  `params` json NOT NULL COMMENT '槽位参数，非自由 prompt',
  `asset_url` varchar(512) NOT NULL,
  `ai_assisted` tinyint NOT NULL DEFAULT '1',
  `review_status` enum('draft','reviewing','approved','rejected') NOT NULL DEFAULT 'draft',
  `review_id` bigint unsigned DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_card` (`card_id`,`review_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='模板生成、人工复核；无用户自由输入';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `card_comics`
--

LOCK TABLES `card_comics` WRITE;
/*!40000 ALTER TABLE `card_comics` DISABLE KEYS */;
/*!40000 ALTER TABLE `card_comics` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `card_interactions`
--

DROP TABLE IF EXISTS `card_interactions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `card_interactions` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `card_id` bigint unsigned NOT NULL,
  `openid` varchar(64) NOT NULL,
  `action` enum('favorite','qa','share') NOT NULL,
  `request_id` varchar(64) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_openid` (`openid`,`created_at`),
  KEY `idx_card` (`card_id`,`action`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='收藏/问答/分享';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `card_interactions`
--

LOCK TABLES `card_interactions` WRITE;
/*!40000 ALTER TABLE `card_interactions` DISABLE KEYS */;
/*!40000 ALTER TABLE `card_interactions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `card_notes`
--

DROP TABLE IF EXISTS `card_notes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `card_notes` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `card_id` bigint unsigned NOT NULL,
  `openid` varchar(64) NOT NULL,
  `content` text NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_openid` (`openid`,`created_at`),
  KEY `idx_card` (`card_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='红色心得';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `card_notes`
--

LOCK TABLES `card_notes` WRITE;
/*!40000 ALTER TABLE `card_notes` DISABLE KEYS */;
/*!40000 ALTER TABLE `card_notes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `card_topic_items`
--

DROP TABLE IF EXISTS `card_topic_items`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `card_topic_items` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `topic_id` bigint unsigned NOT NULL,
  `card_id` bigint unsigned NOT NULL,
  `sort` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_item` (`topic_id`,`card_id`),
  KEY `idx_card` (`card_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='合集条目';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `card_topic_items`
--

LOCK TABLES `card_topic_items` WRITE;
/*!40000 ALTER TABLE `card_topic_items` DISABLE KEYS */;
/*!40000 ALTER TABLE `card_topic_items` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `card_topics`
--

DROP TABLE IF EXISTS `card_topics`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `card_topics` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(64) NOT NULL,
  `subtitle` varchar(128) DEFAULT NULL,
  `description` varchar(255) DEFAULT NULL,
  `cover_url` varchar(512) DEFAULT NULL,
  `sort` int NOT NULL DEFAULT '0',
  `status` enum('draft','published','archived') NOT NULL DEFAULT 'draft',
  `publish_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`,`sort`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='主题合集';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `card_topics`
--

LOCK TABLES `card_topics` WRITE;
/*!40000 ALTER TABLE `card_topics` DISABLE KEYS */;
/*!40000 ALTER TABLE `card_topics` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `chat_messages`
--

DROP TABLE IF EXISTS `chat_messages`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `chat_messages` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `session_id` bigint unsigned NOT NULL,
  `openid` varchar(64) NOT NULL,
  `role` enum('user','assistant','system') NOT NULL,
  `content` mediumtext NOT NULL,
  `phase` varchar(16) DEFAULT NULL COMMENT 'analyze/explain/check',
  `ai_generated` tinyint NOT NULL DEFAULT '0',
  `tokens_in` int NOT NULL DEFAULT '0',
  `tokens_out` int NOT NULL DEFAULT '0',
  `request_id` varchar(64) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_session` (`session_id`,`id`),
  KEY `idx_request` (`request_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='对话消息；180 天后归档';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `chat_messages`
--

LOCK TABLES `chat_messages` WRITE;
/*!40000 ALTER TABLE `chat_messages` DISABLE KEYS */;
/*!40000 ALTER TABLE `chat_messages` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `chat_sessions`
--

DROP TABLE IF EXISTS `chat_sessions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `chat_sessions` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `scenario` varchar(16) NOT NULL DEFAULT 'qa',
  `title` varchar(64) DEFAULT NULL,
  `summary` text COMMENT '裁剪后的历史摘要',
  `msg_count` int NOT NULL DEFAULT '0',
  `status` enum('active','archived','deleted') NOT NULL DEFAULT 'active',
  `last_msg_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_openid` (`openid`,`last_msg_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='会话；历史抽屉数据源';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `chat_sessions`
--

LOCK TABLES `chat_sessions` WRITE;
/*!40000 ALTER TABLE `chat_sessions` DISABLE KEYS */;
/*!40000 ALTER TABLE `chat_sessions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `checkins`
--

DROP TABLE IF EXISTS `checkins`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `checkins` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `card_id` bigint unsigned NOT NULL,
  `checkin_date` date NOT NULL,
  `streak` int NOT NULL DEFAULT '1',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_openid_date` (`openid`,`checkin_date`),
  KEY `idx_openid` (`openid`,`checkin_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='打卡；断签不清零累计值';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `checkins`
--

LOCK TABLES `checkins` WRITE;
/*!40000 ALTER TABLE `checkins` DISABLE KEYS */;
/*!40000 ALTER TABLE `checkins` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `content_reviews`
--

DROP TABLE IF EXISTS `content_reviews`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `content_reviews` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `content_type` enum('card','card_comic','book','excerpt','booklist','report_copy') NOT NULL,
  `content_id` bigint unsigned NOT NULL,
  `content_version` smallint NOT NULL DEFAULT '1',
  `submitter` varchar(64) NOT NULL,
  `reviewer` varchar(64) DEFAULT NULL,
  `final_reviewer` varchar(64) DEFAULT NULL,
  `status` enum('pending','reviewing','approved','rejected','revision') NOT NULL DEFAULT 'pending',
  `checklist` json DEFAULT NULL,
  `findings` text,
  `comments` text,
  `submitted_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reviewed_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_content` (`content_type`,`content_id`,`content_version`),
  KEY `idx_status` (`status`,`submitted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='审核留痕；发布前必须 approved';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `content_reviews`
--

LOCK TABLES `content_reviews` WRITE;
/*!40000 ALTER TABLE `content_reviews` DISABLE KEYS */;
/*!40000 ALTER TABLE `content_reviews` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `content_sources`
--

DROP TABLE IF EXISTS `content_sources`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `content_sources` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `source_type` enum('party_doc','newspaper','archive','website','book','ministry','other') NOT NULL,
  `title` varchar(255) NOT NULL COMMENT '文献/文章/书名',
  `author` varchar(128) DEFAULT NULL,
  `publisher` varchar(128) DEFAULT NULL,
  `publish_date` date DEFAULT NULL,
  `edition` varchar(64) DEFAULT NULL COMMENT '版次/卷期',
  `isbn` varchar(32) DEFAULT NULL,
  `archive_no` varchar(64) DEFAULT NULL,
  `url` varchar(512) DEFAULT NULL,
  `license_note` varchar(255) DEFAULT NULL COMMENT '授权/公开说明',
  `verified_by` varchar(64) DEFAULT NULL,
  `verified_at` datetime(3) DEFAULT NULL,
  `status` enum('active','deprecated') NOT NULL DEFAULT 'active',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_type` (`source_type`,`status`),
  KEY `idx_title` (`title`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='统一来源库';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `content_sources`
--

LOCK TABLES `content_sources` WRITE;
/*!40000 ALTER TABLE `content_sources` DISABLE KEYS */;
/*!40000 ALTER TABLE `content_sources` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `daily_cards`
--

DROP TABLE IF EXISTS `daily_cards`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `daily_cards` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `card_date` date NOT NULL,
  `title` varchar(64) NOT NULL,
  `summary` varchar(255) DEFAULT NULL,
  `body` text NOT NULL,
  `period` varchar(32) DEFAULT NULL,
  `tags` json DEFAULT NULL,
  `topic_ids` json DEFAULT NULL COMMENT '所属主题',
  `image_template` enum('t1','t2','t3','t4','t5','t6') NOT NULL DEFAULT 't1',
  `accent` enum('red','gold','ink') NOT NULL DEFAULT 'red',
  `source_name` varchar(128) NOT NULL,
  `source_id` bigint unsigned DEFAULT NULL COMMENT 'content_sources.id',
  `source_url` varchar(512) DEFAULT NULL,
  `source_note` varchar(255) DEFAULT NULL,
  `verifier` varchar(64) DEFAULT NULL,
  `verified_at` datetime(3) DEFAULT NULL,
  `review_id` bigint unsigned DEFAULT NULL COMMENT '最近审核记录',
  `comic_id` bigint unsigned DEFAULT NULL COMMENT '已审核漫画',
  `ai_interpretation` text COMMENT '预生成深度解读（已审核）',
  `free_days` tinyint NOT NULL DEFAULT '7' COMMENT '免费回看天数',
  `status` enum('draft','reviewed','published','archived') NOT NULL DEFAULT 'draft',
  `published_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_date` (`card_date`),
  KEY `idx_status` (`status`,`published_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='每日卡片；未核验不得发布';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `daily_cards`
--

LOCK TABLES `daily_cards` WRITE;
/*!40000 ALTER TABLE `daily_cards` DISABLE KEYS */;
/*!40000 ALTER TABLE `daily_cards` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `data_export_jobs`
--

DROP TABLE IF EXISTS `data_export_jobs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `data_export_jobs` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `status` enum('pending','done','failed') NOT NULL DEFAULT 'pending',
  `file_url` varchar(500) DEFAULT NULL,
  `expires_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_openid` (`openid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='学习记录导出任务，文件 7 天过期';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `data_export_jobs`
--

LOCK TABLES `data_export_jobs` WRITE;
/*!40000 ALTER TABLE `data_export_jobs` DISABLE KEYS */;
/*!40000 ALTER TABLE `data_export_jobs` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `entitlements`
--

DROP TABLE IF EXISTS `entitlements`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `entitlements` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `order_id` bigint unsigned DEFAULT NULL,
  `product_id` bigint unsigned DEFAULT NULL,
  `kind` enum('monthly','pack') NOT NULL,
  `feature` varchar(32) NOT NULL DEFAULT 'all' COMMENT '月卡为 all；次数包为对应 feature',
  `total` int NOT NULL DEFAULT '0' COMMENT '次数包总量；月卡为 0',
  `used` int NOT NULL DEFAULT '0',
  `valid_from` datetime(3) NOT NULL,
  `valid_to` datetime(3) NOT NULL,
  `status` enum('active','expired','revoked') NOT NULL DEFAULT 'active',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_openid` (`openid`,`kind`,`feature`,`status`,`valid_to`),
  KEY `idx_order` (`order_id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='权益：会员月卡 / 次数包';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `entitlements`
--

LOCK TABLES `entitlements` WRITE;
/*!40000 ALTER TABLE `entitlements` DISABLE KEYS */;
/*!40000 ALTER TABLE `entitlements` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `feedbacks`
--

DROP TABLE IF EXISTS `feedbacks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `feedbacks` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) DEFAULT NULL,
  `type` enum('bug','content','payment','other') NOT NULL DEFAULT 'other',
  `content` text NOT NULL,
  `contact` varchar(64) DEFAULT NULL,
  `status` enum('open','processing','closed') NOT NULL DEFAULT 'open',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='反馈与客服工单';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `feedbacks`
--

LOCK TABLES `feedbacks` WRITE;
/*!40000 ALTER TABLE `feedbacks` DISABLE KEYS */;
/*!40000 ALTER TABLE `feedbacks` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `invite_codes`
--

DROP TABLE IF EXISTS `invite_codes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `invite_codes` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `code` varchar(16) NOT NULL,
  `status` enum('active','disabled') NOT NULL DEFAULT 'active',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_openid` (`openid`),
  UNIQUE KEY `uk_code` (`code`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='邀请码，一人一码';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `invite_codes`
--

LOCK TABLES `invite_codes` WRITE;
/*!40000 ALTER TABLE `invite_codes` DISABLE KEYS */;
/*!40000 ALTER TABLE `invite_codes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `invite_relations`
--

DROP TABLE IF EXISTS `invite_relations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `invite_relations` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `inviter_openid` varchar(64) NOT NULL,
  `invitee_openid` varchar(64) NOT NULL,
  `code` varchar(16) NOT NULL,
  `inviter_reward` int NOT NULL DEFAULT '0' COMMENT '奖励 AI 次数',
  `invitee_reward` int NOT NULL DEFAULT '0',
  `reward_granted` tinyint NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_invitee` (`invitee_openid`),
  KEY `idx_inviter` (`inviter_openid`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='邀请关系；不记录多级，不发佣金';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `invite_relations`
--

LOCK TABLES `invite_relations` WRITE;
/*!40000 ALTER TABLE `invite_relations` DISABLE KEYS */;
/*!40000 ALTER TABLE `invite_relations` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `knowledge_points`
--

DROP TABLE IF EXISTS `knowledge_points`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `knowledge_points` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `subject` varchar(16) NOT NULL,
  `grade` varchar(16) DEFAULT NULL,
  `name` varchar(64) NOT NULL,
  `parent_id` bigint unsigned DEFAULT NULL,
  `path` varchar(255) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_name` (`subject`,`grade`,`name`),
  KEY `idx_parent` (`parent_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='知识点树，用于溯源与前置诊断';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `knowledge_points`
--

LOCK TABLES `knowledge_points` WRITE;
/*!40000 ALTER TABLE `knowledge_points` DISABLE KEYS */;
/*!40000 ALTER TABLE `knowledge_points` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `learning_reports`
--

DROP TABLE IF EXISTS `learning_reports`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `learning_reports` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `period` enum('week','month') NOT NULL,
  `period_key` varchar(16) NOT NULL COMMENT '2026-W43 / 2026-10',
  `stats` json NOT NULL COMMENT '题量/正确率/薄弱点/连续打卡',
  `ai_summary` text,
  `confidence` tinyint DEFAULT NULL,
  `generated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_openid_period` (`openid`,`period`,`period_key`),
  KEY `idx_openid` (`openid`,`generated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='报告；AI 只写总结';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `learning_reports`
--

LOCK TABLES `learning_reports` WRITE;
/*!40000 ALTER TABLE `learning_reports` DISABLE KEYS */;
/*!40000 ALTER TABLE `learning_reports` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `minor_consents`
--

DROP TABLE IF EXISTS `minor_consents`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `minor_consents` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `guardian_name` varchar(40) NOT NULL,
  `guardian_phone_enc` varchar(255) DEFAULT NULL,
  `consent_version` varchar(16) NOT NULL,
  `agreed_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `revoked_at` datetime DEFAULT NULL,
  `status` enum('active','revoked') NOT NULL DEFAULT 'active',
  PRIMARY KEY (`id`),
  KEY `idx_openid` (`openid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='未成年支付监护人同意留痕';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `minor_consents`
--

LOCK TABLES `minor_consents` WRITE;
/*!40000 ALTER TABLE `minor_consents` DISABLE KEYS */;
/*!40000 ALTER TABLE `minor_consents` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `mistakes`
--

DROP TABLE IF EXISTS `mistakes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `mistakes` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `subject` varchar(16) NOT NULL DEFAULT 'math',
  `grade` varchar(16) DEFAULT NULL,
  `source` enum('manual','paste') NOT NULL DEFAULT 'manual',
  `stem` mediumtext NOT NULL,
  `options` json DEFAULT NULL,
  `type` enum('choice','multi','judge','fill','short') NOT NULL DEFAULT 'choice',
  `user_answer` text,
  `correct_answer` text,
  `analysis` json DEFAULT NULL COMMENT '错因/分步讲解/关键一步/前置知识',
  `kp_ids` json DEFAULT NULL,
  `difficulty` tinyint NOT NULL DEFAULT '0',
  `mastery` decimal(3,2) NOT NULL DEFAULT '0.00',
  `status` enum('analyzing','done','failed') NOT NULL DEFAULT 'done',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_openid` (`openid`,`created_at`),
  KEY `idx_status` (`openid`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='错题；无图片字段';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `mistakes`
--

LOCK TABLES `mistakes` WRITE;
/*!40000 ALTER TABLE `mistakes` DISABLE KEYS */;
/*!40000 ALTER TABLE `mistakes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `orders`
--

DROP TABLE IF EXISTS `orders`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `orders` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `order_no` varchar(32) NOT NULL,
  `openid` varchar(64) NOT NULL,
  `product_id` bigint unsigned NOT NULL,
  `product_snapshot` json NOT NULL COMMENT '下单时快照，商品改价不影响历史订单',
  `amount_cents` int NOT NULL,
  `currency` char(3) NOT NULL DEFAULT 'CNY',
  `status` enum('created','paying','paid','fulfilled','refunding','refunded','closed','failed') NOT NULL DEFAULT 'created',
  `channel` enum('wechat','ios_blocked') NOT NULL DEFAULT 'wechat',
  `client_platform` varchar(16) NOT NULL DEFAULT 'android' COMMENT 'ios/android/devtools；iOS 不发起支付',
  `request_id` varchar(64) DEFAULT NULL COMMENT '客户端幂等键',
  `prepay_id` varchar(64) DEFAULT NULL,
  `transaction_id` varchar(64) DEFAULT NULL COMMENT '微信支付单号',
  `paid_at` datetime(3) DEFAULT NULL,
  `fulfilled_at` datetime(3) DEFAULT NULL COMMENT '权益已发放',
  `closed_at` datetime(3) DEFAULT NULL,
  `expire_at` datetime(3) DEFAULT NULL,
  `client_ip` varchar(45) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_order_no` (`order_no`),
  UNIQUE KEY `uk_transaction` (`transaction_id`),
  UNIQUE KEY `uk_request` (`openid`,`request_id`),
  KEY `idx_openid` (`openid`,`created_at`),
  KEY `idx_status` (`status`,`expire_at`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='订单；金额与状态只由服务端推进';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `orders`
--

LOCK TABLES `orders` WRITE;
/*!40000 ALTER TABLE `orders` DISABLE KEYS */;
/*!40000 ALTER TABLE `orders` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `payment_notifies`
--

DROP TABLE IF EXISTS `payment_notifies`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `payment_notifies` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `notify_id` varchar(80) NOT NULL,
  `order_no` varchar(40) NOT NULL,
  `transaction_id` varchar(64) DEFAULT NULL,
  `amount_cents` int unsigned NOT NULL DEFAULT '0',
  `source` enum('notify','query','mock') NOT NULL DEFAULT 'notify',
  `processed_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_notify` (`notify_id`),
  KEY `idx_order` (`order_no`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='回调原始流水，去重与审计';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `payment_notifies`
--

LOCK TABLES `payment_notifies` WRITE;
/*!40000 ALTER TABLE `payment_notifies` DISABLE KEYS */;
/*!40000 ALTER TABLE `payment_notifies` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `practice_sets`
--

DROP TABLE IF EXISTS `practice_sets`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `practice_sets` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `rule_params` json DEFAULT NULL COMMENT '薄弱点与参数',
  `items` json NOT NULL COMMENT '题目与作答',
  `total` int NOT NULL DEFAULT '0',
  `correct` int NOT NULL DEFAULT '0',
  `status` enum('doing','done') NOT NULL DEFAULT 'doing',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `finished_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_openid` (`openid`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='个性化推题记录，规则引擎为主';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `practice_sets`
--

LOCK TABLES `practice_sets` WRITE;
/*!40000 ALTER TABLE `practice_sets` DISABLE KEYS */;
/*!40000 ALTER TABLE `practice_sets` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `products`
--

DROP TABLE IF EXISTS `products`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `products` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `code` varchar(32) NOT NULL COMMENT 'vip_month / pack_deep_10 …',
  `name` varchar(64) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  `kind` enum('monthly','pack') NOT NULL DEFAULT 'monthly',
  `feature` varchar(32) DEFAULT NULL COMMENT '次数包对应的 feature',
  `price_cents` int NOT NULL,
  `currency` char(3) NOT NULL DEFAULT 'CNY',
  `quota_amount` int NOT NULL DEFAULT '0' COMMENT '次数包数量',
  `duration_days` int NOT NULL DEFAULT '30' COMMENT '会员天数 / 包有效期',
  `badge` varchar(16) DEFAULT NULL COMMENT '推荐 / 省 8 元',
  `sort_order` int NOT NULL DEFAULT '0',
  `features` json DEFAULT NULL,
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_code` (`code`),
  KEY `idx_status_sort` (`status`,`sort_order`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='商品定义，价格以分计';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `products`
--

LOCK TABLES `products` WRITE;
/*!40000 ALTER TABLE `products` DISABLE KEYS */;
/*!40000 ALTER TABLE `products` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `quota_ledgers`
--

DROP TABLE IF EXISTS `quota_ledgers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `quota_ledgers` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `request_id` varchar(64) NOT NULL,
  `openid` varchar(64) NOT NULL,
  `feature` varchar(32) NOT NULL,
  `scenario` varchar(16) DEFAULT NULL COMMENT 'qa/mistake/card/card_deep/book/book_thread/report/image',
  `source` enum('free','vip','pack') NOT NULL,
  `amount` int NOT NULL DEFAULT '1',
  `status` enum('reserved','committed','refunded') NOT NULL DEFAULT 'reserved',
  `quota_id` bigint unsigned DEFAULT NULL,
  `entitlement_id` bigint unsigned DEFAULT NULL,
  `reason` varchar(64) DEFAULT NULL,
  `settled_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_request` (`request_id`) COMMENT '幂等：一次请求只扣一次',
  KEY `idx_openid_time` (`openid`,`created_at`),
  KEY `idx_feature_day` (`feature`,`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='额度流水，可对账';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `quota_ledgers`
--

LOCK TABLES `quota_ledgers` WRITE;
/*!40000 ALTER TABLE `quota_ledgers` DISABLE KEYS */;
/*!40000 ALTER TABLE `quota_ledgers` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `quotas`
--

DROP TABLE IF EXISTS `quotas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `quotas` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `feature` varchar(32) NOT NULL,
  `period_type` enum('day','week','month') NOT NULL,
  `period_key` varchar(16) NOT NULL COMMENT '2026-10-20 / 2026-W43 / 2026-10',
  `total` int NOT NULL DEFAULT '0',
  `used` int NOT NULL DEFAULT '0',
  `reserved` int NOT NULL DEFAULT '0' COMMENT '预扣未结算',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_quota` (`openid`,`feature`,`period_type`,`period_key`),
  KEY `idx_openid` (`openid`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='额度快照；免费与会员按周期分别计数';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `quotas`
--

LOCK TABLES `quotas` WRITE;
/*!40000 ALTER TABLE `quotas` DISABLE KEYS */;
/*!40000 ALTER TABLE `quotas` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `red_books`
--

DROP TABLE IF EXISTS `red_books`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `red_books` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(128) NOT NULL,
  `author` varchar(64) DEFAULT NULL,
  `publisher` varchar(128) DEFAULT NULL,
  `publish_year` smallint DEFAULT NULL,
  `category` varchar(32) DEFAULT NULL,
  `theme_tags` json DEFAULT NULL,
  `intro` text,
  `background_note` text COMMENT '历史背景导读（人工）',
  `cover_url` varchar(512) DEFAULT NULL,
  `source_name` varchar(128) NOT NULL,
  `source_id` bigint unsigned DEFAULT NULL,
  `source_url` varchar(512) DEFAULT NULL,
  `source_note` varchar(255) DEFAULT NULL,
  `background_source_id` bigint unsigned DEFAULT NULL,
  `verifier` varchar(64) DEFAULT NULL,
  `verified_at` datetime(3) DEFAULT NULL,
  `review_id` bigint unsigned DEFAULT NULL,
  `status` enum('draft','reviewed','published','archived') NOT NULL DEFAULT 'draft',
  `sort` int NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_category` (`category`,`status`),
  KEY `idx_status` (`status`,`sort`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='书目：无全文、无音频字段';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `red_books`
--

LOCK TABLES `red_books` WRITE;
/*!40000 ALTER TABLE `red_books` DISABLE KEYS */;
/*!40000 ALTER TABLE `red_books` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `refunds`
--

DROP TABLE IF EXISTS `refunds`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `refunds` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `refund_no` varchar(40) NOT NULL,
  `order_id` bigint unsigned NOT NULL,
  `order_no` varchar(40) NOT NULL,
  `openid` varchar(64) NOT NULL,
  `amount_cents` int unsigned NOT NULL,
  `reason` varchar(200) DEFAULT NULL,
  `status` enum('pending','processing','success','failed') NOT NULL DEFAULT 'pending',
  `auto` tinyint NOT NULL DEFAULT '1',
  `channel_refund_id` varchar(64) DEFAULT NULL,
  `fail_reason` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `success_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_refund_no` (`refund_no`),
  KEY `idx_order` (`order_id`),
  KEY `idx_openid` (`openid`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='退款单，mock 模式直接成功';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `refunds`
--

LOCK TABLES `refunds` WRITE;
/*!40000 ALTER TABLE `refunds` DISABLE KEYS */;
/*!40000 ALTER TABLE `refunds` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `review_cards`
--

DROP TABLE IF EXISTS `review_cards`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `review_cards` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `mistake_id` bigint unsigned NOT NULL,
  `due_at` datetime(3) NOT NULL,
  `interval_days` int NOT NULL DEFAULT '1',
  `ease` decimal(4,2) NOT NULL DEFAULT '2.50',
  `reps` int NOT NULL DEFAULT '0',
  `lapses` int NOT NULL DEFAULT '0',
  `last_review_at` datetime(3) DEFAULT NULL,
  `status` enum('active','mastered','paused') NOT NULL DEFAULT 'active',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_due` (`openid`,`status`,`due_at`),
  KEY `idx_mistake` (`mistake_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='微复习计划（SM-2 简化）';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `review_cards`
--

LOCK TABLES `review_cards` WRITE;
/*!40000 ALTER TABLE `review_cards` DISABLE KEYS */;
/*!40000 ALTER TABLE `review_cards` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `schema_migrations`
--

DROP TABLE IF EXISTS `schema_migrations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `schema_migrations` (
  `version` varchar(32) NOT NULL COMMENT '迁移编号，如 001',
  `filename` varchar(128) NOT NULL COMMENT '文件名，便于人工核对',
  `checksum` char(64) NOT NULL COMMENT '迁移文件的 sha256（已归一化换行）',
  `applied_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `duration_ms` int unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='迁移版本表：由 scripts/migrate.js 维护';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `schema_migrations`
--

LOCK TABLES `schema_migrations` WRITE;
/*!40000 ALTER TABLE `schema_migrations` DISABLE KEYS */;
/*!40000 ALTER TABLE `schema_migrations` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `sms_codes`
--

DROP TABLE IF EXISTS `sms_codes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sms_codes` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `phone_hash` char(64) NOT NULL,
  `scene` enum('bind','delete') NOT NULL DEFAULT 'bind',
  `code_hash` char(64) NOT NULL,
  `used` tinyint NOT NULL DEFAULT '0',
  `expires_at` datetime NOT NULL,
  `used_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_phone_scene` (`phone_hash`,`scene`,`used`,`expires_at`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='短信验证码，5 分钟过期';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `sms_codes`
--

LOCK TABLES `sms_codes` WRITE;
/*!40000 ALTER TABLE `sms_codes` DISABLE KEYS */;
/*!40000 ALTER TABLE `sms_codes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `user_openids`
--

DROP TABLE IF EXISTS `user_openids`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_openids` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `user_id` bigint unsigned NOT NULL,
  `unionid` varchar(64) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_seen_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_openid` (`openid`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='openid 到用户的映射，换机合并用';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `user_openids`
--

LOCK TABLES `user_openids` WRITE;
/*!40000 ALTER TABLE `user_openids` DISABLE KEYS */;
/*!40000 ALTER TABLE `user_openids` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `user_sync_items`
--

DROP TABLE IF EXISTS `user_sync_items`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_sync_items` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL,
  `resource` varchar(32) NOT NULL COMMENT 'mistake/card_note/favorite_set/checkin_set/bookshelf/book_note',
  `record_id` varchar(64) NOT NULL COMMENT '客户端记录 id；集合类资源固定 all',
  `payload` json DEFAULT NULL COMMENT '记录内容；删除时为空',
  `deleted` tinyint NOT NULL DEFAULT '0',
  `client_updated_at` datetime(3) NOT NULL COMMENT '客户端 LWW 时间',
  `server_updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_sync_item` (`openid`,`resource`,`record_id`),
  KEY `idx_sync_pull` (`openid`,`server_updated_at`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='学习数据云同步（记录级快照）';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `user_sync_items`
--

LOCK TABLES `user_sync_items` WRITE;
/*!40000 ALTER TABLE `user_sync_items` DISABLE KEYS */;
/*!40000 ALTER TABLE `user_sync_items` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) NOT NULL COMMENT '微信 openid（静默获取）',
  `unionid` varchar(64) DEFAULT NULL,
  `nickname` varchar(64) DEFAULT NULL,
  `avatar_url` varchar(512) DEFAULT NULL,
  `role` varchar(16) NOT NULL DEFAULT 'user' COMMENT 'user/admin，仅服务端使用',
  `phone_enc` varbinary(255) DEFAULT NULL COMMENT '加密手机号，解密需审计',
  `phone_hash` char(64) DEFAULT NULL COMMENT '手机号 hash，用于唯一性',
  `status` enum('guest','pending_verify','formal','deleting','deleted') NOT NULL DEFAULT 'guest',
  `formal_at` datetime DEFAULT NULL,
  `deleted_at` datetime DEFAULT NULL,
  `age_band` enum('unknown','under14','14to18','adult') NOT NULL DEFAULT 'unknown',
  `grade` varchar(16) DEFAULT NULL COMMENT '初一/高一…',
  `subject_focus` varchar(32) NOT NULL DEFAULT 'math',
  `last_active_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_openid` (`openid`),
  UNIQUE KEY `uk_phone_hash` (`phone_hash`),
  KEY `idx_status_active` (`status`,`last_active_at`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='用户：游客与正式账号共用一行';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `users`
--

LOCK TABLES `users` WRITE;
/*!40000 ALTER TABLE `users` DISABLE KEYS */;
/*!40000 ALTER TABLE `users` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-11-24 18:06:32
