-- Pembongkaran tabel variants: satu produk = satu ukuran, harga, dan stok.
--
-- Kolom weight_grams, price_idr, dan stock dipindahkan langsung ke tabel
-- products. Tabel order_items, stock_movements, dan product_photos dibangun
-- ulang untuk merujuk product_id tanpa ketergantungan ke variants.
ALTER TABLE products ADD COLUMN weight_grams INTEGER NOT NULL DEFAULT 1000;
ALTER TABLE products ADD COLUMN price_idr INTEGER NOT NULL DEFAULT 1000;
ALTER TABLE products ADD COLUMN stock INTEGER NOT NULL DEFAULT 0;

DROP INDEX IF EXISTS idx_order_items_variant;
DROP INDEX IF EXISTS idx_stock_movements_variant;
DROP INDEX IF EXISTS idx_product_photos_variant;
DROP INDEX IF EXISTS idx_variants_product;

CREATE TABLE order_items_new (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL,
  name_snapshot TEXT NOT NULL,
  price_snapshot INTEGER NOT NULL,
  qty INTEGER NOT NULL
);

INSERT INTO order_items_new (id, order_id, product_id, name_snapshot, price_snapshot, qty)
  SELECT oi.id, oi.order_id, COALESCE(v.product_id, oi.variant_id), oi.name_snapshot, oi.price_snapshot, oi.qty
  FROM order_items oi
  LEFT JOIN variants v ON v.id = oi.variant_id;

DROP TABLE order_items;
ALTER TABLE order_items_new RENAME TO order_items;
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items(product_id);

CREATE TABLE stock_movements_new (
  id TEXT PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  order_id INTEGER REFERENCES orders(id),
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL
);

INSERT INTO stock_movements_new (id, product_id, delta, reason, order_id, actor, created_at)
  SELECT sm.id, v.product_id, sm.delta, sm.reason, sm.order_id, sm.actor, sm.created_at
  FROM stock_movements sm
  JOIN variants v ON v.id = sm.variant_id;

DROP TABLE stock_movements;
ALTER TABLE stock_movements_new RENAME TO stock_movements;
CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id, created_at);

CREATE TABLE product_photos_new (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL,
  data_sm TEXT,
  data_md TEXT,
  version INTEGER NOT NULL DEFAULT 1
);

INSERT INTO product_photos_new (id, product_id, sort_order, data, data_sm, data_md, version)
  SELECT id, product_id, sort_order, data, data_sm, data_md, version FROM product_photos;

DROP TABLE product_photos;
ALTER TABLE product_photos_new RENAME TO product_photos;
CREATE INDEX IF NOT EXISTS idx_product_photos_product ON product_photos(product_id);

DROP TABLE IF EXISTS variants;
