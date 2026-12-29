// Tambah produk baru — satu halaman khusus, hasilnya langsung diarahkan ke
// halaman ubah produk yang baru dibuat.

import { fail, redirect } from "@sveltejs/kit";
import { parsePhotoInput } from "#lib/photos";
import { adminCreateProduct } from "#lib/server/admin";
import { requireAdmin } from "#lib/server/admin-auth";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ cookies }) => {
  await requireAdmin(cookies);
  return {};
};

export const actions: Actions = {
  buat: async ({ cookies, request }) => {
    const session = await requireAdmin(cookies);
    const form = await request.formData();
    const weightRaw = String(form.get("weight") ?? "").replace(/[^\d]/g, "");
    const priceRaw = String(form.get("price") ?? "").replace(/[^\d]/g, "");
    const resellerPriceRaw = String(form.get("reseller_price") ?? "").replace(/[^\d]/g, "");
    const stockRaw = String(form.get("stock") ?? "").replace(/[^\d]/g, "");
    const photos = form
      .getAll("photos")
      .map((v) => parsePhotoInput(String(v ?? "")))
      .filter((photo) => photo.lg !== "");
    const result = await adminCreateProduct(
      {
        name: String(form.get("name") ?? ""),
        description: String(form.get("description") ?? ""),
        weightGrams: Number(weightRaw || "0"),
        priceIdr: Number(priceRaw || "0"),
        resellerPriceIdr: resellerPriceRaw === "" ? null : Number(resellerPriceRaw),
        stock: Number(stockRaw || "0"),
        photos,
      },
      session.email,
    );
    if (!result.ok) return fail(400, { message: result.error });
    redirect(303, `/admin/produk/${result.productId}`);
  },
};
