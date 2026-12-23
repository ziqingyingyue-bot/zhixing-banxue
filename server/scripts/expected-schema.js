/**
 * 迁移期望：表与列的唯一事实来源。
 * 同时被 scripts/check-migrations.js（静态解析 SQL）和 scripts/check-db.js（连真实库）引用，
 * 避免两处清单各写一遍后慢慢漂移。
 */
const EXPECTED_TABLES = {
  '001_identity.sql': ['users', 'auth_tokens'],
  '002_quota_entitlement.sql': ['quotas', 'quota_ledgers', 'entitlements'],
  '003_products.sql': ['products'],
  '004_orders.sql': ['orders'],
  '005_ai.sql': ['chat_sessions', 'chat_messages'],
  '006_mistakes.sql': ['knowledge_points', 'mistakes', 'review_cards', 'practice_sets'],
  '007_red_cards.sql': [
    'content_sources',
    'content_reviews',
    'card_topics',
    'card_topic_items',
    'daily_cards',
    'card_comics',
    'card_notes',
    'card_interactions',
    'checkins'
  ],
  '008_library.sql': ['red_books', 'book_toc', 'book_excerpts', 'booklists', 'booklist_items', 'bookshelf', 'book_notes'],
  '009_reports.sql': ['learning_reports', 'feedbacks'],
  '010_account_payment.sql': [
    'user_openids',
    'sms_codes',
    'minor_consents',
    'account_deletions',
    'data_export_jobs',
    'payment_notifies',
    'refunds'
  ],
  '011_ai.sql': ['ai_usage_logs'],
  '012_sync_invite.sql': ['user_sync_items', 'invite_codes', 'invite_relations'],
  '013_ai_endpoint_config.sql': ['ai_endpoint_config'],
  // 014/015 只改商品数据，不建表
  '014_product_price.sql': [],
  '015_quarter_badge.sql': [],
  '016_user_ai_endpoint.sql': ['user_ai_endpoints']
}

// 代码里真实出现过的列（services / routes / middleware）
const REQUIRED_COLUMNS = {
  users: ['openid', 'role', 'status', 'phone_enc', 'phone_hash', 'last_active_at', 'formal_at', 'deleted_at'],
  auth_tokens: ['token_hash', 'jti', 'openid', 'device_id', 'ip', 'expires_at', 'revoked_at'],
  quotas: ['openid', 'feature', 'period_type', 'period_key', 'total', 'used', 'reserved'],
  quota_ledgers: [
    'request_id',
    'openid',
    'feature',
    'source',
    'amount',
    'status',
    'quota_id',
    'entitlement_id',
    'scenario',
    'reason',
    'settled_at'
  ],
  entitlements: ['openid', 'order_id', 'kind', 'feature', 'total', 'used', 'valid_from', 'valid_to', 'status'],
  products: [
    'code',
    'name',
    'description',
    'kind',
    'feature',
    'price_cents',
    'quota_amount',
    'duration_days',
    'badge',
    'sort_order',
    'status'
  ],
  orders: [
    'order_no',
    'openid',
    'product_id',
    'product_snapshot',
    'amount_cents',
    'status',
    'client_platform',
    'request_id',
    'prepay_id',
    'transaction_id',
    'paid_at',
    'fulfilled_at',
    'closed_at',
    'expire_at'
  ],
  user_openids: ['openid', 'user_id', 'unionid', 'last_seen_at'],
  sms_codes: ['phone_hash', 'scene', 'code_hash', 'expires_at'],
  minor_consents: ['openid', 'guardian_name', 'guardian_phone_enc', 'consent_version', 'agreed_at', 'status'],
  account_deletions: ['openid', 'status', 'delete_after'],
  payment_notifies: ['notify_id', 'order_no', 'transaction_id', 'amount_cents', 'source', 'processed_at'],
  refunds: [
    'refund_no',
    'order_id',
    'order_no',
    'openid',
    'amount_cents',
    'reason',
    'status',
    'auto',
    'channel_refund_id',
    'success_at'
  ],
  user_sync_items: ['openid', 'resource', 'record_id', 'payload', 'deleted', 'client_updated_at', 'server_updated_at'],
  invite_codes: ['openid', 'code', 'status'],
  invite_relations: ['inviter_openid', 'invitee_openid', 'code', 'inviter_reward', 'invitee_reward', 'reward_granted'],
  ai_endpoint_config: [
    'name',
    'base_url',
    'model',
    'path',
    'api_key_enc',
    'api_key_hint',
    'temperature',
    'max_tokens',
    'enabled',
    'last_ok_at',
    'last_error',
    'updated_at'
  ],
  user_ai_endpoints: [
    'openid',
    'base_url',
    'model',
    'path',
    'api_key_enc',
    'api_key_hint',
    'temperature',
    'max_tokens',
    'enabled',
    'last_ok_at',
    'last_error',
    'updated_at'
  ]
}

/** 期望的表总数（用于和实库 information_schema 对账） */
const EXPECTED_TABLE_COUNT = Object.values(EXPECTED_TABLES).reduce((n, list) => n + list.length, 0)

module.exports = { EXPECTED_TABLES, REQUIRED_COLUMNS, EXPECTED_TABLE_COUNT }
