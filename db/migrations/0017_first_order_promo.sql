-- Promo pemesan pertama (diskon % dengan batas potongan maksimal) & pelacakan device/IP.
ALTER TABLE orders ADD COLUMN discount_idr INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN promo_label TEXT;
ALTER TABLE orders ADD COLUMN device_id TEXT;
ALTER TABLE orders ADD COLUMN client_ip TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_phone_status ON orders(customer_phone, status);
CREATE INDEX IF NOT EXISTS idx_orders_device_status ON orders(device_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_ip_created ON orders(client_ip, created_at);
