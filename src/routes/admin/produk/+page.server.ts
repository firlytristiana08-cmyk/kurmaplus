// Produk — halaman daftar: detail, foto, harga, dan stok diatur di
// /admin/produk/[id]; produk baru lewat /admin/produk/tambah.

import { requireAdmin } from "#lib/server/admin-auth";
import { getDb, getSettings } from "#lib/server/db";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ cookies }) => {
  await requireAdmin(cookies);
  const db = await getDb();
  const settings = await getSettings();
  const products = await db.all<{
    id: number;
    name: string;
    weight_grams: number;
    price_idr: number;
    reseller_price_idr: number | null;
    stock: number;
    is_active: number;
    is_best_seller: number;
  }>(
    "SELECT id, name, weight_grams, price_idr, reseller_price_idr, stock, is_active, is_best_seller FROM products ORDER BY sort_order, id",
  );
  const photos = await db.all<{ id: number; product_id: number }>(
    "SELECT id, product_id FROM product_photos ORDER BY product_id, sort_order, id",
  );
  return {
    products,
    photos,
    threshold: Number(settings.low_stock_threshold ?? "10"),
  };
};
