/**
 * 一次性数据修正：把历史测试订单的金额对齐到当前商品价。
 *
 * 背景：这些订单是本地冒烟测试产生的（状态 refunded、transaction_id 以 mock_txn_ 开头），
 * 金额取自旧商品价（月度会员 19 元）。改价后订单页仍显示 19，与实际商品价不一致。
 *
 * 必须三表同时改，否则数据自相矛盾：
 *   orders.amount_cents           订单金额
 *   payment_notifies.amount_cents 支付流水金额（对账依据）
 *   refunds.amount_cents          退款金额
 *
 * 安全边界：
 * - 只处理 mock_txn_ 开头的测试交易，真实微信交易号不会命中；
 * - 只处理 refunded 状态，不动已生效订单；
 * - 单个事务，任何一步失败全部回滚。
 *
 * 用法：node scripts/align-test-orders.js [--dry]
 */
const db = require('../src/db')

const DRY = process.argv.includes('--dry')

async function main() {
  const rows = await db.query(
    `SELECT o.id, o.order_no, o.amount_cents, o.product_snapshot, o.transaction_id,
            p.price_cents AS live_price, p.name AS product_name
       FROM orders o
       JOIN products p ON p.code = JSON_UNQUOTE(JSON_EXTRACT(o.product_snapshot, '$.code'))
      WHERE o.transaction_id LIKE 'mock_txn_%'
        AND o.status = 'refunded'
        AND o.amount_cents <> p.price_cents`
  )

  if (!rows.length) {
    console.log('没有需要修正的订单')
    return
  }

  console.log(`找到 ${rows.length} 笔需要修正：`)
  for (const row of rows) {
    console.log(`  ${row.order_no}  ${row.amount_cents} → ${row.live_price} 分（${row.product_name}）`)
  }

  if (DRY) {
    console.log('\n--dry 模式，未写入。去掉 --dry 才会真正执行。')
    return
  }

  const result = await db.tx(async (conn) => {
    let orders = 0
    let notifies = 0
    let refunds = 0

    for (const row of rows) {
      const snapshot = typeof row.product_snapshot === 'string' ? JSON.parse(row.product_snapshot) : row.product_snapshot
      // 用商品表当前价格，而不是快照里的旧价（否则改了个寂寞）
      const nextCents = Number(row.live_price)
      if (!Number.isFinite(nextCents) || nextCents <= 0) continue

      // 1) 订单金额 + 快照里的 priceCents 一起对齐
      const nextSnapshot = Object.assign({}, snapshot, { priceCents: nextCents })
      const [o] = await conn.execute('UPDATE orders SET amount_cents = ?, product_snapshot = ? WHERE id = ?', [
        nextCents,
        JSON.stringify(nextSnapshot),
        row.id
      ])
      orders += o.affectedRows

      // 2) 支付流水金额（对账依据，不改会导致「订单金额 ≠ 支付金额」告警）
      const [n] = await conn.execute('UPDATE payment_notifies SET amount_cents = ? WHERE order_no = ?', [
        nextCents,
        row.order_no
      ])
      notifies += n.affectedRows

      // 3) 退款金额
      const [r] = await conn.execute('UPDATE refunds SET amount_cents = ? WHERE order_no = ?', [
        nextCents,
        row.order_no
      ])
      refunds += r.affectedRows
    }

    return { orders, notifies, refunds }
  })

  console.log(`\n完成：orders ${result.orders} 行，payment_notifies ${result.notifies} 行，refunds ${result.refunds} 行`)
}

main()
  .then(() => db.close())
  .catch(async (err) => {
    console.error('失败:', err.code || err.message)
    await db.close().catch(() => {})
    process.exit(1)
  })
