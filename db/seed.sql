-- Data awal portal pelanggan KURMAPLUS (model 1 produk = 1 item).
-- Harga, stok, dan nomor WhatsApp pemilik BERSIFAT SEMENTARA dan wajib
-- dikonfirmasi pemilik sebelum rilis (lihat DECISIONS.md).

INSERT INTO products (id, slug, name, description, photo, photo_2, photo_3, weight_grams, price_idr, stock, sort_order, is_active, is_best_seller) VALUES
  (1, 'sukari-1-kg', 'Kurma Sukari 1 kg',
   'Sukari dari Al-Qassim, Arab Saudi. Butir sedang berwarna cokelat muda keemasan, tekstur lembut agak kenyal, rasa manis seperti karamel dengan kandungan air yang cukup sehingga terasa lembap. Simpan dalam wadah kedap di suhu ruang, atau di kulkas bila ingin lebih padat.',
   'sukari.webp', 'sukari-2.webp', 'sukari-3.webp', 1000, 65000, 20, 1, 1, 1),
  (2, 'sukari-3-kg', 'Kurma Sukari 3 kg',
   'Sukari dari Al-Qassim, Arab Saudi. Butir sedang berwarna cokelat muda keemasan, tekstur lembut agak kenyal, rasa manis seperti karamel dengan kandungan air yang cukup sehingga terasa lembap. Simpan dalam wadah kedap di suhu ruang, atau di kulkas bila ingin lebih padat.',
   'sukari.webp', 'sukari-2.webp', 'sukari-3.webp', 3000, 279000, 10, 2, 1, 1),
  (3, 'ajwa-500-gr', 'Kurma Ajwa 500 gr',
   'Ajwa dari Madinah, Arab Saudi. Butir kecil berwarna hitam pekat, permukaan sedikit kering namun isinya lembut, rasa manis pekat dengan sedikit rasa rempah. Simpan di tempat sejuk dan kering, hindari panas matahari langsung.',
   'ajwa.webp', 'ajwa-2.webp', 'ajwa-3.webp', 500, 135000, 15, 3, 1, 1),
  (4, 'ajwa-1-kg', 'Kurma Ajwa 1 kg',
   'Ajwa dari Madinah, Arab Saudi. Butir kecil berwarna hitam pekat, permukaan sedikit kering namun isinya lembut, rasa manis pekat dengan sedikit rasa rempah. Simpan di tempat sejuk dan kering, hindari panas matahari langsung.',
   'ajwa.webp', 'ajwa-2.webp', 'ajwa-3.webp', 1000, 255000, 12, 4, 1, 1),
  (5, 'ajwa-3-kg', 'Kurma Ajwa 3 kg',
   'Ajwa dari Madinah, Arab Saudi. Butir kecil berwarna hitam pekat, permukaan sedikit kering namun isinya lembut, rasa manis pekat dengan sedikit rasa rempah. Simpan di tempat sejuk dan kering, hindari panas matahari langsung.',
   'ajwa.webp', 'ajwa-2.webp', 'ajwa-3.webp', 3000, 1000000, 10, 5, 1, 1),
  (6, 'ajwa-5-kg', 'Kurma Ajwa 5 kg',
   'Ajwa dari Madinah, Arab Saudi. Butir kecil berwarna hitam pekat, permukaan sedikit kering namun isinya lembut, rasa manis pekat dengan sedikit rasa rempah. Simpan di tempat sejuk dan kering, hindari panas matahari langsung.',
   'ajwa.webp', 'ajwa-2.webp', 'ajwa-3.webp', 5000, 1500000, 20, 6, 1, 1),
  (7, 'algeria-madu-1-kg', 'Algeria Madu 1 kg',
   'Kurma Algeria pilihan dengan rasa manis legit seperti madu dan tekstur daging buah yang lembut kenyal. Segar, alami, dan pas untuk stok camilan sehat harian maupun menu berbuka puasa.',
   'tunisia.webp', 'tunisia-2.webp', 'tunisia-3.webp', 1000, 49000, 20, 7, 1, 0),
  (8, 'algeria-madu-5-kg', 'Algeria Madu 5 kg',
   'Kurma Algeria pilihan dengan rasa manis legit seperti madu dan tekstur daging buah yang lembut kenyal. Segar, alami, dan pas untuk stok camilan sehat harian maupun menu berbuka puasa.',
   'tunisia.webp', 'tunisia-2.webp', 'tunisia-3.webp', 5000, 215000, 13, 8, 1, 0);

INSERT INTO settings (key, value) VALUES
  ('order_cutoff_weekday', '4'),
  ('order_cutoff_time', '23:59'),
  ('payment_timeout_minutes', '60'),
  ('daily_capacity', '20'),
  ('geo_bounds_min_lat', '-6.95'),
  ('geo_bounds_max_lat', '-5.85'),
  ('geo_bounds_min_lng', '106.25'),
  ('geo_bounds_max_lng', '107.45'),
  ('whatsapp_owner', '6281234567890');
