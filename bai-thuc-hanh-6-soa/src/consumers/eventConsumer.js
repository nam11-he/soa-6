const amqp = require('amqplib');
const db = require('../config/db');

const QUEUE_NAME = 'reporting_events';

async function handleEvent(event) {
  const { event_id, type, payload } = event;
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    if (event_id) {
      const dup = await client.query('SELECT 1 FROM processed_events WHERE event_id = $1', [event_id]);
      if (dup.rows.length > 0) {
        await client.query('ROLLBACK');
        return;
      }
      await client.query('INSERT INTO processed_events (event_id, event_type) VALUES ($1, $2)', [
        event_id,
        type,
      ]);
    }

    if (type === 'PRODUCT_UPSERTED') {
      const { product_id, sku, product_name, category_name, current_cost_price, current_selling_price, stock_quantity } = payload;
      await client.query(
        `INSERT INTO dim_products (product_id, sku, product_name, category_name, current_cost_price, current_selling_price, stock_quantity, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (product_id) DO UPDATE SET
           sku = EXCLUDED.sku,
           product_name = EXCLUDED.product_name,
           category_name = EXCLUDED.category_name,
           current_cost_price = EXCLUDED.current_cost_price,
           current_selling_price = EXCLUDED.current_selling_price,
           stock_quantity = EXCLUDED.stock_quantity,
           updated_at = NOW()`,
        [product_id, sku, product_name, category_name || 'General', current_cost_price, current_selling_price, stock_quantity]
      );
    } else if (type === 'ORDER_COMPLETED') {
      const { order_id, order_code, order_date, extra_cost = 0, items = [] } = payload;
      let totalRev = 0;
      let totalCost = Number(extra_cost);

      for (const it of items) {
        totalRev += Number(it.quantity) * Number(it.unit_price);
        totalCost += Number(it.quantity) * Number(it.unit_cost);
      }

      await client.query(
        `INSERT INTO fact_orders (order_id, order_code, order_date, status, total_revenue, total_cost, gross_profit)
         VALUES ($1, $2, $3, 'COMPLETED', $4, $5, $6)
         ON CONFLICT (order_id) DO NOTHING`,
        [order_id, order_code, order_date || new Date().toISOString(), totalRev, totalCost, totalRev - totalCost]
      );

      for (const it of items) {
        const rev = Number(it.quantity) * Number(it.unit_price);
        const cost = Number(it.quantity) * Number(it.unit_cost);
        await client.query(
          `INSERT INTO fact_order_items (order_id, product_id, quantity_sold, unit_price, unit_cost, item_revenue, item_cost, item_profit)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [order_id, it.product_id, it.quantity, it.unit_price, it.unit_cost, rev, cost, rev - cost]
        );
        await client.query(
          `UPDATE dim_products SET stock_quantity = GREATEST(stock_quantity - $1, 0), updated_at = NOW() WHERE product_id = $2`,
          [it.quantity, it.product_id]
        );
      }
    } else if (type === 'ORDER_REFUNDED') {
      const { order_id } = payload;
      const ord = await client.query(`UPDATE fact_orders SET status = 'REFUNDED' WHERE order_id = $1 AND status = 'COMPLETED' RETURNING order_id`, [order_id]);
      if (ord.rows.length > 0) {
        const itemsRes = await client.query(`SELECT product_id, quantity_sold FROM fact_order_items WHERE order_id = $1`, [order_id]);
        for (const it of itemsRes.rows) {
          await client.query(
            `UPDATE dim_products SET stock_quantity = stock_quantity + $1, updated_at = NOW() WHERE product_id = $2`,
            [it.quantity_sold, it.product_id]
          );
        }
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function startEventConsumer() {
  if (process.env.ENABLE_RABBITMQ !== 'true') {
    console.log('[RabbitMQ] Đang tắt (ENABLE_RABBITMQ != true). Sử dụng Internal REST API để đồng bộ.');
    return;
  }

  const url = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
  const conn = await amqp.connect(url);
  const channel = await conn.createChannel();
  await channel.assertQueue(QUEUE_NAME, { durable: true });
  console.log(`[RabbitMQ] Đang lắng nghe sự kiện SOA tại queue: ${QUEUE_NAME}`);

  channel.consume(QUEUE_NAME, async (msg) => {
    if (!msg) return;
    try {
      const event = JSON.parse(msg.content.toString());
      await handleEvent(event);
      channel.ack(msg);
    } catch (err) {
      console.error('[RabbitMQ] Lỗi xử lý message:', err.message);
      channel.nack(msg, false, false);
    }
  });
}

module.exports = { startEventConsumer };
