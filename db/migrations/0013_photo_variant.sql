-- Foto per varian: satu card katalog = satu varian, dan setiap varian bisa
-- punya fotonya sendiri.
--
-- Bentuk data:
--   variant_id IS NULL  -> foto milik PRODUK (dipakai galeri halaman produk,
--                          dan menjadi cadangan untuk varian tanpa foto)
--   variant_id = N      -> foto milik varian N, tampil di card katalognya
--
-- Kenapa tidak mengganti product_id: galeri halaman produk tetap memakai foto
-- produk, dan foto lama harus terus berfungsi tanpa migrasi data. Menambah
-- kolom yang boleh kosong berarti tidak ada baris lama yang perlu diubah.
--
-- Ditulis tanpa IF NOT EXISTS (SQLite menolaknya). Pelari migrasi Postgres
-- memeriksa information_schema lebih dulu, dan galat 42701 (kolom sudah ada)
-- ditelan sebagai jaring pengaman.
ALTER TABLE product_photos ADD COLUMN variant_id INTEGER REFERENCES variants(id);

-- Card katalog mencari foto berdasarkan varian, jadi ini jalur panas.
-- Sebagian besar baris bernilai NULL (foto produk), dan indeks parsial
-- menjaga ukurannya kecil sekaligus cepat.
CREATE INDEX IF NOT EXISTS idx_product_photos_variant
  ON product_photos(variant_id)
  WHERE variant_id IS NOT NULL;
