-- Aktifkan kembali RLS pada tabel yang dibangun ulang di migrasi 0015.
-- Hanya berlaku di Postgres/Supabase (dilewati di SQLite lokal).
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_photos ENABLE ROW LEVEL SECURITY;
