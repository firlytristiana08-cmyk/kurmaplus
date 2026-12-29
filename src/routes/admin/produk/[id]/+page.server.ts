// Ubah produk: detail, foto galeri, harga, berat, stok, dan hapus produk.

import { fail, redirect } from "@sveltejs/kit";
import { parsePhotoInput } from "#lib/photos";
import {
  adminAddProductPhotos,
  adminAdjustStock,
  adminDeleteProduct,
  adminDeleteProductPhoto,
  adminUpdateProduct,
} from "#lib/server/admin";
import { requireAdmin } from "#lib/server/admin-auth";
import { getDb, getSettings } from "#lib/server/db";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ cookies, params }) => {
  await requireAdmin(cookies);
  const db = await getDb();
  const settings = await getSettings();
  const productId = Number(params.id);
  const product = await db.get<{
    id: number;
    slug: string;
    name: string;
    description: string;
    weight_grams: number;
    price_idr: number;
    reseller_price_idr: number | null;
    stock: number;
    sort_order: number;
    is_active: number;
    is_best_seller: number;
    locked: number;
  }>(
    `SELECT p.id, p.slug, p.name, p.description, p.weight_grams, p.price_idr, p.reseller_price_idr, p.stock, p.sort_order, p.is_active, p.is_best_seller,
			(SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
			 WHERE oi.product_id = p.id AND o.status = 'pending_payment') AS locked
		 FROM products p WHERE p.id = ?`,
    [productId],
  );
  if (!product) {
    throw redirect(303, "/admin/produk");
  }
  const photos = await db.all<{ id: number; sort_order: number }>(
    "SELECT id, sort_order FROM product_photos WHERE product_id = ? ORDER BY sort_order, id",
    [productId],
  );
  return {
    product,
    photos: photos.map((photo) => ({
      id: photo.id,
      src: `/api/foto/${photo.id}?w=600`,
    })),
    threshold: Number(settings.low_stock_threshold ?? "10"),
    isDev: import.meta.env.DEV,
  };
};

export const actions: Actions = {
  detail: async ({ cookies, request, params }) => {
    const session = await requireAdmin(cookies);
    const form = await request.formData();
    const sortRaw = String(form.get("sort_order") ?? "").replace(/[^\d]/g, "");
    const weightRaw = String(form.get("weight") ?? "").replace(/[^\d]/g, "");
    const priceRaw = String(form.get("price") ?? "").replace(/[^\d]/g, "");
    const resellerPriceRaw = String(form.get("reseller_price") ?? "").replace(/[^\d]/g, "");
    const result = await adminUpdateProduct(
      Number(params.id),
      {
        name: String(form.get("name") ?? ""),
        description: String(form.get("description") ?? ""),
        ...(weightRaw === "" ? {} : { weightGrams: Number(weightRaw) }),
        ...(priceRaw === "" ? {} : { priceIdr: Number(priceRaw) }),
        resellerPriceIdr: resellerPriceRaw === "" ? null : Number(resellerPriceRaw),
        ...(sortRaw === "" ? {} : { sortOrder: Number(sortRaw) }),
        isBestSeller: String(form.get("best")) === "1",
      },
      session.email,
    );
    if (!result.ok) return fail(400, { message: result.error });
    return { saved: true };
  },
  produk: async ({ cookies, request, params }) => {
    const session = await requireAdmin(cookies);
    const form = await request.formData();
    const result = await adminUpdateProduct(
      Number(params.id),
      { isActive: String(form.get("active")) === "1" },
      session.email,
    );
    if (!result.ok) return fail(400, { message: result.error });
    return { saved: true };
  },
  foto_tambah: async ({ cookies, request, params }) => {
    const session = await requireAdmin(cookies);
    const form = await request.formData();
    const photos = form
      .getAll("photos")
      .map((v) => parsePhotoInput(String(v ?? "")))
      .filter((photo) => photo.lg !== "");
    const result = await adminAddProductPhotos(Number(params.id), photos, session.email);
    if (!result.ok) return fail(400, { message: result.error });
    return { saved: true };
  },
  foto_hapus: async ({ cookies, request }) => {
    const session = await requireAdmin(cookies);
    const form = await request.formData();
    const result = await adminDeleteProductPhoto(Number(form.get("photo_id")), session.email);
    if (!result.ok) return fail(400, { message: result.error });
    return { saved: true };
  },
  stok: async ({ cookies, request, params }) => {
    const session = await requireAdmin(cookies);
    const form = await request.formData();
    const deltaRaw = String(form.get("delta") ?? "").replace(/[^\d-]/g, "");
    const result = await adminAdjustStock(
      Number(params.id),
      Number(deltaRaw || "0"),
      String(form.get("reason") ?? ""),
      session.email,
    );
    if (!result.ok) return fail(400, { message: result.error });
    return { saved: true };
  },
  hapus_produk: async ({ cookies, request, params }) => {
    const session = await requireAdmin(cookies);
    await request.formData();
    const result = await adminDeleteProduct(Number(params.id), session.email);
    if (!result.ok) return fail(400, { message: result.error });
    redirect(303, "/admin/produk");
  },
};
