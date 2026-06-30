export const leftSample = `{
  "meta": {
    "version": "1.2.3",
    "generatedAt": "2026-06-29T10:15:30Z",
    "source": "order-service",
    "env": "prod"
  },
  "order": {
    "id": "ORD-20260629-0001",
    "status": "PROCESSING",
    "createdAt": "2026-06-29T10:15:29Z",
    "customer": {
      "id": "CUST-10001",
      "name": "张三",
      "vip": true,
      "level": 3,
      "email": "zhangsan@example.com",
      "address": {
        "city": "北京",
        "postcode": "100022",
        "country": "中国"
      }
    },
    "items": [
      { "sku": "SKU-1001", "name": "机械键盘 K1", "price": 599, "quantity": 2 },
      { "sku": "SKU-1002", "name": "无线鼠标 M3", "price": 299, "quantity": 1 }
    ],
    "total": 1497
  }
}`

export const rightSample = leftSample
  .replace('"1.2.3"', '"1.2.4"')
  .replace('"PROCESSING"', '"SHIPPED"')
  .replace('"price": 599', '"price": 649')
  .replace('        "postcode": "100022",\n', '')
