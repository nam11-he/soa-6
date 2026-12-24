const db = require('../config/db');

function parseDateRange(req) {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const fromDate = req.query.from_date ? `${req.query.from_date}T00:00:00.000Z` : thirtyDaysAgo.toISOString();
  const toDate = req.query.to_date ? `${req.query.to_date}T23:59:59.999Z` : now.toISOString();
  return { fromDate, toDate };
}

exports.getOverviewReport = async (req, res) => {
  const { fromDate, toDate } = parseDateRange(req);
  try {
    const stockQuery = `
      SELECT 
        COUNT(*)::int AS total_skus,
        COALESCE(SUM(stock_quantity), 0)::int AS total_stock_quantity,
        COALESCE(SUM(stock_quantity * current_cost_price), 0)::numeric AS inventory_valuation
      FROM dim_products
    `;

    const orderSummaryQuery = `
      SELECT 
        COUNT(DISTINCT o.order_id)::int AS total_completed_orders,
        COALESCE(SUM(o.total_revenue), 0)::numeric AS total_revenue,
        COALESCE(SUM(o.total_cost), 0)::numeric AS total_cost,
        COALESCE(SUM(o.gross_profit), 0)::numeric AS total_profit
      FROM fact_orders o
      WHERE o.status = 'COMPLETED'
        AND o.order_date BETWEEN $1 AND $2
    `;

    const soldQtyQuery = `
      SELECT COALESCE(SUM(oi.quantity_sold), 0)::int AS total_quantity_sold
      FROM fact_order_items oi
      JOIN fact_orders o ON oi.order_id = o.order_id
      WHERE o.status = 'COMPLETED'
        AND o.order_date BETWEEN $1 AND $2
    `;

    const [stockRes, orderRes, soldRes] = await Promise.all([
      db.query(stockQuery),
      db.query(orderSummaryQuery, [fromDate, toDate]),
      db.query(soldQtyQuery, [fromDate, toDate]),
    ]);

    const rev = Number(orderRes.rows[0].total_revenue);
    const profit = Number(orderRes.rows[0].total_profit);

    res.json({
      period: { from: fromDate, to: toDate },
      inventory: {
        total_skus: stockRes.rows[0].total_skus,
        total_stock_quantity: stockRes.rows[0].total_stock_quantity,
        inventory_valuation: Number(stockRes.rows[0].inventory_valuation),
      },
      sales: {
        total_completed_orders: orderRes.rows[0].total_completed_orders,
        total_quantity_sold: soldRes.rows[0].total_quantity_sold,
        total_revenue: rev,
        total_cost: Number(orderRes.rows[0].total_cost),
        total_profit: profit,
        profit_margin_percent: rev > 0 ? Number(((profit / rev) * 100).toFixed(2)) : 0,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getProductReport = async (req, res) => {
  const { fromDate, toDate } = parseDateRange(req);
  const { product_id, category } = req.query;

  try {
    const params = [fromDate, toDate];
    let filterClause = '';

    if (product_id) {
      params.push(product_id);
      filterClause += ` AND p.product_id = $${params.length}`;
    }
    if (category) {
      params.push(category);
      filterClause += ` AND p.category_name = $${params.length}`;
    }

    const query = `
      SELECT 
        p.product_id,
        p.sku,
        p.product_name,
        p.category_name,
        p.stock_quantity,
        p.current_cost_price::numeric,
        p.current_selling_price::numeric,
        COALESCE(SUM(oi.quantity_sold), 0)::int AS quantity_sold,
        COALESCE(SUM(oi.item_revenue), 0)::numeric AS revenue,
        COALESCE(SUM(oi.item_cost), 0)::numeric AS cost,
        COALESCE(SUM(oi.item_profit), 0)::numeric AS profit
      FROM dim_products p
      LEFT JOIN fact_order_items oi ON p.product_id = oi.product_id
      LEFT JOIN fact_orders o ON oi.order_id = o.order_id
        AND o.status = 'COMPLETED'
        AND o.order_date BETWEEN $1 AND $2
      WHERE 1=1 ${filterClause}
      GROUP BY p.product_id, p.sku, p.product_name, p.category_name, p.stock_quantity, p.current_cost_price, p.current_selling_price
      ORDER BY profit DESC, quantity_sold DESC
    `;

    const { rows } = await db.query(query, params);
    const items = rows.map((r) => {
      const rev = Number(r.revenue);
      const profit = Number(r.profit);
      return {
        ...r,
        current_cost_price: Number(r.current_cost_price),
        current_selling_price: Number(r.current_selling_price),
        revenue: rev,
        cost: Number(r.cost),
        profit,
        profit_margin_percent: rev > 0 ? Number(((profit / rev) * 100).toFixed(2)) : 0,
      };
    });

    res.json({
      period: { from: fromDate, to: toDate },
      total_items: items.length,
      items,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getOrderReport = async (req, res) => {
  const { fromDate, toDate } = parseDateRange(req);
  const { status } = req.query;
  const page = Math.max(parseInt(req.query.page || '1', 10), 1);
  const size = Math.min(Math.max(parseInt(req.query.size || '20', 10), 1), 100);
  const offset = (page - 1) * size;

  try {
    const params = [fromDate, toDate];
    let statusClause = '';
    if (status) {
      params.push(status.toUpperCase());
      statusClause = ` AND o.status = $${params.length}`;
    }

    const query = `
      SELECT 
        o.order_id,
        o.order_code,
        o.order_date,
        o.status,
        o.total_revenue::numeric,
        o.total_cost::numeric,
        o.gross_profit::numeric,
        COALESCE(SUM(oi.quantity_sold), 0)::int AS total_items_sold,
        COALESCE(
          JSON_AGG(
            JSON_BUILD_OBJECT(
              'product_id', oi.product_id,
              'product_name', p.product_name,
              'quantity_sold', oi.quantity_sold,
              'unit_price', oi.unit_price,
              'unit_cost', oi.unit_cost,
              'item_revenue', oi.item_revenue,
              'item_cost', oi.item_cost,
              'item_profit', oi.item_profit
            )
          ) FILTER (WHERE oi.id IS NOT NULL), '[]'
        ) AS items
      FROM fact_orders o
      LEFT JOIN fact_order_items oi ON o.order_id = oi.order_id
      LEFT JOIN dim_products p ON oi.product_id = p.product_id
      WHERE o.order_date BETWEEN $1 AND $2 ${statusClause}
      GROUP BY o.order_id, o.order_code, o.order_date, o.status, o.total_revenue, o.total_cost, o.gross_profit
      ORDER BY o.order_date DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;

    const { rows } = await db.query(query, [...params, size, offset]);
    const orders = rows.map((o) => ({
      ...o,
      total_revenue: Number(o.total_revenue),
      total_cost: Number(o.total_cost),
      gross_profit: Number(o.gross_profit),
    }));

    res.json({
      period: { from: fromDate, to: toDate },
      pagination: { page, size, count: orders.length },
      orders,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.syncProduct = async (req, res) => {
  const {
    product_id,
    sku,
    product_name,
    category_name = 'General',
    current_cost_price = 0,
    current_selling_price = 0,
    stock_quantity = 0,
  } = req.body;

  if (!product_id || !sku || !product_name) {
    return res.status(400).json({ error: 'product_id, sku, product_name là bắt buộc' });
  }

  try {
    const query = `
      INSERT INTO dim_products (
        product_id, sku, product_name, category_name,
        current_cost_price, current_selling_price, stock_quantity, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      ON CONFLICT (product_id) DO UPDATE SET
        sku = EXCLUDED.sku,
        product_name = EXCLUDED.product_name,
        category_name = EXCLUDED.category_name,
        current_cost_price = EXCLUDED.current_cost_price,
        current_selling_price = EXCLUDED.current_selling_price,
        stock_quantity = EXCLUDED.stock_quantity,
        updated_at = NOW()
      RETURNING *
    `;
    const { rows } = await db.query(query, [
      product_id,
      sku,
      product_name,
      category_name,
      current_cost_price,
      current_selling_price,
      stock_quantity,
    ]);
    res.status(200).json({ message: 'Đồng bộ sản phẩm thành công', product: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.syncOrder = async (req, res) => {
  const {
    order_id,
    order_code,
    order_date = new Date().toISOString(),
    status = 'COMPLETED',
    extra_cost = 0,
    items = [],
  } = req.body;

  if (!order_id || !order_code || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'order_id, order_code và items là bắt buộc' });
  }

  const client = await db.connect();
  try {
    await client.query('BEGIN');

    const existCheck = await client.query('SELECT order_id FROM fact_orders WHERE order_id = $1', [order_id]);
    if (existCheck.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(200).json({ message: 'Đơn hàng đã tồn tại (Idempotent skip)', order_id });
    }

    let totalRevenue = 0;
    let totalCost = Number(extra_cost);

    const computedItems = items.map((it) => {
      const qty = Number(it.quantity);
      const uPrice = Number(it.unit_price);
      const uCost = Number(it.unit_cost);
      const itemRev = qty * uPrice;
      const itemCost = qty * uCost;
      totalRevenue += itemRev;
      totalCost += itemCost;
      return {
        product_id: it.product_id,
        quantity_sold: qty,
        unit_price: uPrice,
        unit_cost: uCost,
        item_revenue: itemRev,
        item_cost: itemCost,
        item_profit: itemRev - itemCost,
      };
    });

    const grossProfit = totalRevenue - totalCost;

    await client.query(
      `INSERT INTO fact_orders (order_id, order_code, order_date, status, total_revenue, total_cost, gross_profit)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [order_id, order_code, order_date, status.toUpperCase(), totalRevenue, totalCost, grossProfit]
    );

    for (const item of computedItems) {
      await client.query(
        `INSERT INTO fact_order_items (
          order_id, product_id, quantity_sold, unit_price, unit_cost, item_revenue, item_cost, item_profit
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          order_id,
          item.product_id,
          item.quantity_sold,
          item.unit_price,
          item.unit_cost,
          item.item_revenue,
          item.item_cost,
          item.item_profit,
        ]
      );

      if (status.toUpperCase() === 'COMPLETED') {
        await client.query(
          `UPDATE dim_products
           SET stock_quantity = GREATEST(stock_quantity - $1, 0), updated_at = NOW()
           WHERE product_id = $2`,
          [item.quantity_sold, item.product_id]
        );
      }
    }

    await client.query('COMMIT');
    res.status(201).json({
      message: 'Đồng bộ đơn hàng báo cáo thành công',
      summary: { order_id, total_revenue: totalRevenue, total_cost: totalCost, gross_profit: grossProfit },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
};
