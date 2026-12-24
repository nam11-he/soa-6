CREATE TABLE IF NOT EXISTS dim_products (
    product_id VARCHAR(64) PRIMARY KEY,
    sku VARCHAR(64) UNIQUE NOT NULL,
    product_name VARCHAR(255) NOT NULL,
    category_name VARCHAR(128) DEFAULT 'General',
    current_cost_price NUMERIC(15, 2) NOT NULL DEFAULT 0,
    current_selling_price NUMERIC(15, 2) NOT NULL DEFAULT 0,
    stock_quantity INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS fact_orders (
    order_id VARCHAR(64) PRIMARY KEY,
    order_code VARCHAR(64) UNIQUE NOT NULL,
    order_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(32) NOT NULL DEFAULT 'COMPLETED',
    total_revenue NUMERIC(15, 2) NOT NULL DEFAULT 0,
    total_cost NUMERIC(15, 2) NOT NULL DEFAULT 0,
    gross_profit NUMERIC(15, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS fact_order_items (
    id SERIAL PRIMARY KEY,
    order_id VARCHAR(64) NOT NULL REFERENCES fact_orders(order_id) ON DELETE CASCADE,
    product_id VARCHAR(64) NOT NULL REFERENCES dim_products(product_id),
    quantity_sold INT NOT NULL,
    unit_price NUMERIC(15, 2) NOT NULL,
    unit_cost NUMERIC(15, 2) NOT NULL,
    item_revenue NUMERIC(15, 2) NOT NULL,
    item_cost NUMERIC(15, 2) NOT NULL,
    item_profit NUMERIC(15, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS processed_events (
    event_id VARCHAR(128) PRIMARY KEY,
    event_type VARCHAR(64) NOT NULL,
    processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_orders_date_status ON fact_orders(order_date, status);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON fact_order_items(product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON fact_order_items(order_id);

INSERT INTO dim_products (product_id, sku, product_name, category_name, current_cost_price, current_selling_price, stock_quantity)
VALUES
    ('PRD-001', 'KB-MECH-01', 'Bàn phím cơ không dây Keychron K2', 'Phụ kiện', 1200000, 1850000, 45),
    ('PRD-002', 'MS-LOGI-02', 'Chuột không dây Logitech MX Master 3S', 'Phụ kiện', 1650000, 2490000, 30),
    ('PRD-003', 'MN-DELL-03', 'Màn hình Dell UltraSharp 27 inch 4K', 'Màn hình', 8500000, 11900000, 12),
    ('PRD-004', 'HP-SONY-04', 'Tai nghe chống ồn Sony WH-1000XM5', 'Âm thanh', 5200000, 7490000, 20)
ON CONFLICT (product_id) DO NOTHING;

INSERT INTO fact_orders (order_id, order_code, order_date, status, total_revenue, total_cost, gross_profit)
VALUES
    ('ORD-1001', 'DH-20261120-01', NOW() - INTERVAL '2 days', 'COMPLETED', 6190000, 4050000, 2140000),
    ('ORD-1002', 'DH-20261121-02', NOW() - INTERVAL '1 day', 'COMPLETED', 11900000, 8500000, 3400000),
    ('ORD-1003', 'DH-20261122-03', NOW(), 'COMPLETED', 9340000, 6400000, 2940000)
ON CONFLICT (order_id) DO NOTHING;

INSERT INTO fact_order_items (order_id, product_id, quantity_sold, unit_price, unit_cost, item_revenue, item_cost, item_profit)
VALUES
    ('ORD-1001', 'PRD-001', 2, 1850000, 1200000, 3700000, 2400000, 1300000),
    ('ORD-1001', 'PRD-002', 1, 2490000, 1650000, 2490000, 1650000, 840000),
    ('ORD-1002', 'PRD-003', 1, 11900000, 8500000, 11900000, 8500000, 3400000),
    ('ORD-1003', 'PRD-001', 1, 1850000, 1200000, 1850000, 1200000, 650000),
    ('ORD-1003', 'PRD-004', 1, 7490000, 5200000, 7490000, 5200000, 2290000);
