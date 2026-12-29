-- Harga reseller B2B per produk, daftar mitra reseller terverifikasi, dan penanda pesanan B2B.
ALTER TABLE products ADD COLUMN reseller_price_idr INTEGER;
ALTER TABLE orders ADD COLUMN is_reseller INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS resellers (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT,
  note TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_resellers_email_active ON resellers(email, is_active);
