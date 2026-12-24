# Reporting Service (SOA Independent Microservice)

Dịch vụ báo cáo độc lập tuân thủ kiến trúc **SOA**:
- **Cổng dịch vụ (Port):** `8084`
- **Cơ sở dữ liệu riêng (`reporting_db`):** PostgreSQL chạy độc lập tại cổng `5433`
- **Chức năng:** Thống kê tồn kho, số lượng hàng bán, doanh thu, chi phí, lợi nhuận theo **Sản phẩm** và **Đơn hàng**.

## 1. Khởi chạy nhanh bằng Docker Compose

```bash
docker-compose up -d --build
```

Sau khi chạy xong:
- Service API hoạt động tại: `http://localhost:8084`
- PostgreSQL DB hoạt động tại: `localhost:5433` (User: `report_user`, Pass: `report_password`, DB: `reporting_db`)

## 2. Danh sách API sử dụng ngay

### Kiểm tra trạng thái Service
`GET http://localhost:8084/health`

### Báo cáo tổng quan (Tồn kho, SL bán, Doanh thu, Chi phí, Lợi nhuận)
`GET http://localhost:8084/api/v1/reports/overview?from_date=2026-01-01&to_date=2026-12-31`

### Báo cáo theo Sản phẩm
`GET http://localhost:8084/api/v1/reports/products?from_date=2026-01-01&to_date=2026-12-31`

### Báo cáo theo Đơn hàng
`GET http://localhost:8084/api/v1/reports/orders?from_date=2026-01-01&to_date=2026-12-31&status=COMPLETED`

### Đồng bộ Sản phẩm / Tồn kho mới (Internal SOA Webhook)
`POST http://localhost:8084/api/v1/internal/sync/products`
```json
{
  "product_id": "PRD-005",
  "sku": "SSD-SAM-05",
  "product_name": "Ổ cứng SSD Samsung 990 Pro 1TB",
  "category_name": "Lưu trữ",
  "current_cost_price": 2100000,
  "current_selling_price": 2890000,
  "stock_quantity": 50
}
```

### Đồng bộ Đơn hàng hoàn tất mới (Internal SOA Webhook)
`POST http://localhost:8084/api/v1/internal/sync/orders`
```json
{
  "order_id": "ORD-1004",
  "order_code": "DH-20261122-04",
  "extra_cost": 30000,
  "items": [
    {
      "product_id": "PRD-005",
      "quantity": 2,
      "unit_price": 2890000,
      "unit_cost": 2100000
    }
  ]
}
```
