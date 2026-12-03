-- Aktifkan Row Level Security (RLS) pada seluruh tabel public di Postgres/Supabase.
--
-- Semua akses database aplikasi berjalan lewat sisi server menggunakan role
-- `postgres` (Hyperdrive / pooler) yang memiliki `BYPASSRLS`, sedangkan
-- `@supabase/supabase-js` hanya dipakai untuk Auth. Tanpa policy tambahan untuk
-- `anon`/`authenticated`, Data API Supabase otomatis menolak akses publik ke
-- seluruh tabel.
--
-- SQLite lokal tidak mengenal sintaks RLS, sehingga entri ini ditandai
-- `postgresOnly: true` di `src/lib/server/migrasi.ts` dan dilewati di jalur SQLite.
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_photo_seq ENABLE ROW LEVEL SECURITY;
