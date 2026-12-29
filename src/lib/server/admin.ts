// Pintu tulis tunggal Portal Admin (PRD Portal Admin — aturan kode #2):
// semua perubahan data admin berjalan lewat fungsi-fungsi di berkas ini, yang
// menulis perubahan + stock_movements + audit_log dalam SATU transaksi, dengan
// validasi perpindahan status (BA-01..BA-05). Halaman tidak menulis langsung
// ke tabel. Berjalan di atas dua driver (SQLite pratinjau / Postgres produksi).

import type { PhotoTiers } from "#lib/photos";
import type { Db } from "./db";
import { getDb, getSettings } from "./db";
import { idFotoBerikutnya } from "./foto-sequence";
import type { OrderStatus } from "./orders";

export type AdminResult = { ok: true } | { ok: false; error: string };

function fail(error: string): AdminResult {
  return { ok: false, error };
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// Audit log admin.

interface AuditInput {
  actor: string;
  entity: "order" | "product" | "settings" | "export" | "reseller";
  entityId: string;
  action: string;
  before: unknown;
  after: unknown;
  at: string;
}

async function writeAudit(tx: Db, input: AuditInput): Promise<void> {
  await tx.run(
    "INSERT INTO audit_log (id, actor, entity, entity_id, action, before_json, after_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [
      crypto.randomUUID(),
      input.actor,
      input.entity,
      input.entityId,
      input.action,
      input.before === null || input.before === undefined ? null : JSON.stringify(input.before),
      input.after === null || input.after === undefined ? null : JSON.stringify(input.after),
      input.at,
    ],
  );
}

export interface AuditEntry {
  id: string;
  actor: string;
  entity: string;
  entityId: string;
  action: string;
  before: unknown;
  after: unknown;
  createdAt: string;
}

function parseJson(text: string | null): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// Status pesanan (BA-01..BA-05).

// Maju satu langkah; koreksi mundur satu langkah untuk paid/packed/shipped/done.
const FORWARD: Partial<Record<OrderStatus, OrderStatus>> = {
  paid: "packed",
  packed: "shipped",
  shipped: "done",
};
const BACKWARD: Partial<Record<OrderStatus, OrderStatus>> = {
  packed: "paid",
  shipped: "packed",
  done: "shipped",
};

export function allowedStatusActions(status: OrderStatus): {
  forward: OrderStatus | null;
  backward: OrderStatus | null;
  canCancel: boolean;
  canManualPaid: boolean;
} {
  return {
    forward: FORWARD[status] ?? null,
    backward: BACKWARD[status] ?? null,
    canCancel: status === "paid" || status === "packed",
    canManualPaid: status === "pending_payment",
  };
}

interface StatusChangeOptions {
  actor: string;
  reason?: string | null;
  restoreStock?: boolean;
  now?: Date;
}

async function stockReturn(
  tx: Db,
  orderId: number,
  reason: "cancel_return" | "expire_return",
  actor: string,
  at: string,
): Promise<void> {
  const items = await tx.all<{ product_id: number; qty: number }>(
    "SELECT product_id, qty FROM order_items WHERE order_id = ?",
    [orderId],
  );
  for (const item of items) {
    await tx.run("UPDATE products SET stock = stock + ? WHERE id = ?", [item.qty, item.product_id]);
    await tx.run(
      "INSERT INTO stock_movements (id, product_id, delta, reason, order_id, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [crypto.randomUUID(), item.product_id, item.qty, reason, orderId, actor, at],
    );
  }
}

export async function adminChangeStatus(
  code: string,
  to: OrderStatus,
  options: StatusChangeOptions,
): Promise<AdminResult> {
  const db = await getDb();
  const now = (options.now ?? new Date()).toISOString();
  return db.transaction(async (tx) => {
    const row = await tx.get<{
      id: number;
      status: OrderStatus;
      delivery_date: string;
      total_idr: number;
    }>("SELECT id, status, delivery_date, total_idr FROM orders WHERE code = ?", [code]);
    if (!row) return fail("Pesanan tidak ditemukan.");
    const from = row.status;
    if (from === to) return fail("Status sudah demikian.");

    if (to === "cancelled") {
      // BA-03: hanya dari dibayar atau dikemas; alasan wajib.
      if (from !== "paid" && from !== "packed") {
        return fail("Pembatalan hanya dari status Dibayar atau Dikemas.");
      }
      const reason = (options.reason ?? "").trim();
      if (reason === "") return fail("Alasan pembatalan wajib diisi.");
      const restore = options.restoreStock !== false;
      if (restore) {
        await stockReturn(tx, row.id, "cancel_return", options.actor, now);
      }
      await tx.run("UPDATE orders SET status = 'cancelled', cancelled_reason = ? WHERE id = ?", [
        reason,
        row.id,
      ]);
      await writeAudit(tx, {
        actor: options.actor,
        entity: "order",
        entityId: code,
        action: "order_cancelled",
        before: { status: from },
        after: { status: "cancelled", reason, stock_restored: restore },
        at: now,
      });
      return { ok: true as const };
    }

    if (to === "expired") return fail("Kedaluwarsa diurus sistem, bukan admin.");

    const forward = FORWARD[from] === to;
    const backward = BACKWARD[from] === to;
    if (!forward && !backward) {
      return fail(`Perpindahan ${from} → ${to} tidak sah.`);
    }
    if (backward && !(options.reason ?? "").trim()) {
      return fail("Koreksi mundur wajib disertai alasan.");
    }

    // Waktu tiap langkah maju; dikosongkan saat dikoreksi mundur.
    const timePatch =
      to === "packed"
        ? "packed_at = ?, shipped_at = NULL, done_at = NULL"
        : to === "shipped"
          ? "shipped_at = ?, done_at = NULL"
          : to === "done"
            ? "done_at = ?"
            : to === "paid"
              ? "packed_at = NULL, shipped_at = NULL, done_at = NULL"
              : "1 = 1";
    const params: (string | number)[] = [];
    if (to === "packed" || to === "shipped" || to === "done") params.push(now);
    params.push(row.id);
    await tx.run(`UPDATE orders SET status = ?, ${timePatch} WHERE id = ?`, [to, ...params]);
    await writeAudit(tx, {
      actor: options.actor,
      entity: "order",
      entityId: code,
      action: "status_changed",
      before: { status: from },
      after: {
        status: to,
        direction: forward ? "forward" : "back",
        reason: (options.reason ?? "").trim() || null,
      },
      at: now,
    });
    return { ok: true as const };
  });
}

export async function adminManualPaid(
  code: string,
  reason: string,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  const trimmed = reason.trim();
  if (trimmed === "") return fail("Alasan penandaan manual wajib diisi (BA-02).");
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const row = await tx.get<{ id: number; status: OrderStatus }>(
      "SELECT id, status FROM orders WHERE code = ?",
      [code],
    );
    if (!row) return fail("Pesanan tidak ditemukan.");
    if (row.status !== "pending_payment") return fail("Hanya pesanan menunggu bayar.");
    await tx.run(
      "UPDATE orders SET status = 'paid', paid_at = ?, manual_paid_reason = ? WHERE id = ?",
      [at, trimmed, row.id],
    );
    await tx.run("UPDATE payments SET status = 'success' WHERE order_id = ?", [row.id]);
    await writeAudit(tx, {
      actor,
      entity: "order",
      entityId: code,
      action: "manual_paid",
      before: { status: "pending_payment" },
      after: { status: "paid", reason: trimmed },
      at,
    });
    return { ok: true as const };
  });
}

// Ongkir (BA-06).

// Ongkir cukup dua keadaan: belum dikonfirmasi / sudah dikonfirmasi lunas.
// Nilai lama di database ("not_booked", "booked", "billed") diperlakukan
// sebagai belum dikonfirmasi supaya tidak perlu migrasi data.
export type ShippingStatus = "pending" | "paid";
const SHIPPING_STATUSES: ShippingStatus[] = ["pending", "paid"];

// Nilai apa pun selain "paid" dianggap belum dikonfirmasi.
export function normalizeShippingStatus(value: string | null | undefined): ShippingStatus {
  return value === "paid" ? "paid" : "pending";
}

export interface ShippingPatch {
  shippingStatus?: ShippingStatus;
  shippingActualIdr?: number | null;
  courierBooked?: boolean;
}

export async function adminSetShipping(
  code: string,
  patch: ShippingPatch,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  if (patch.shippingStatus !== undefined && !SHIPPING_STATUSES.includes(patch.shippingStatus)) {
    return fail("Status ongkir tidak dikenal.");
  }
  if (
    patch.shippingActualIdr !== undefined &&
    patch.shippingActualIdr !== null &&
    (!Number.isInteger(patch.shippingActualIdr) || patch.shippingActualIdr < 0)
  ) {
    return fail("Nominal ongkir harus bilangan bulat ≥ 0.");
  }
  // Ongkir hanya boleh dikonfirmasi bila nominalnya sudah dicatat: templat
  // WhatsApp "Tagih ongkir" mengambil angka ini, sehingga konfirmasi tanpa
  // nominal akan mengirim "ongkir sebesar Rp0" ke pembeli.
  if (patch.shippingStatus === "paid" && patch.shippingActualIdr === null) {
    return fail("Isi nominal ongkir sebelum mengonfirmasi.");
  }
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const row = await tx.get<{
      id: number;
      shipping_status: string;
      shipping_actual_idr: number | null;
      courier_booked_at: string | null;
    }>(
      "SELECT id, shipping_status, shipping_actual_idr, courier_booked_at FROM orders WHERE code = ?",
      [code],
    );
    if (!row) return fail("Pesanan tidak ditemukan.");
    const before = {
      shipping_status: row.shipping_status,
      shipping_actual_idr: row.shipping_actual_idr,
      courier_booked_at: row.courier_booked_at,
    };
    const nextStatus = normalizeShippingStatus(patch.shippingStatus ?? row.shipping_status);
    const nextAmount =
      patch.shippingActualIdr !== undefined ? patch.shippingActualIdr : row.shipping_actual_idr;
    const nextBookedAt = patch.courierBooked ? at : row.courier_booked_at;
    // Ongkir juga tidak boleh berstatus lunas bila nominalnya kosong — termasuk
    // data lama yang dikonfirmasi sebelum aturan ini berlaku.
    if (nextStatus === "paid" && (nextAmount === null || nextAmount === undefined)) {
      return fail("Isi nominal ongkir sebelum mengonfirmasi.");
    }
    // Tanpa perubahan nyata: jangan tulis apa pun. Sebelumnya setiap klik
    // "Simpan" menghasilkan baris audit yang isinya identik sebelum-sesudah.
    if (
      normalizeShippingStatus(row.shipping_status) === nextStatus &&
      row.shipping_actual_idr === nextAmount &&
      row.courier_booked_at === nextBookedAt
    ) {
      return { ok: true as const };
    }
    await tx.run(
      "UPDATE orders SET shipping_status = ?, shipping_actual_idr = ?, courier_booked_at = ? WHERE id = ?",
      [nextStatus, nextAmount, nextBookedAt, row.id],
    );
    await writeAudit(tx, {
      actor,
      entity: "order",
      entityId: code,
      action: "shipping_updated",
      before,
      after: {
        shipping_status: nextStatus,
        shipping_actual_idr: nextAmount,
        courier_booked_at: nextBookedAt,
      },
      at,
    });
    return { ok: true as const };
  });
}

// Tanggal kirim (BA-07).

export async function adminMoveDelivery(
  code: string,
  date: string,
  note: string,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("Tanggal harus berformat YYYY-MM-DD.");
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const trimmed = note.trim();
  if (trimmed === "") return fail("Catatan pemindahan wajib diisi.");
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const row = await tx.get<{ id: number; delivery_date: string; courier: string }>(
      "SELECT id, delivery_date, courier FROM orders WHERE code = ?",
      [code],
    );
    if (!row) return fail("Pesanan tidak ditemukan.");
    if (row.courier !== "COD" && weekday !== 0 && weekday !== 6) {
      return fail("Tanggal kirim Grab/Gojek hanya Sabtu atau Minggu.");
    }
    await tx.run("UPDATE orders SET delivery_date = ? WHERE id = ?", [date, row.id]);
    await writeAudit(tx, {
      actor,
      entity: "order",
      entityId: code,
      action: "delivery_moved",
      before: { delivery_date: row.delivery_date },
      after: { delivery_date: date, note: trimmed },
      at,
    });
    return { ok: true as const };
  });
}

// Catatan internal dan pengembalian dana (AD-11, BA-04).

export async function adminSaveNote(
  code: string,
  note: string,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const row = await tx.get<{ id: number; internal_note: string | null }>(
      "SELECT id, internal_note FROM orders WHERE code = ?",
      [code],
    );
    if (!row) return fail("Pesanan tidak ditemukan.");
    await tx.run("UPDATE orders SET internal_note = ? WHERE id = ?", [note.trim() || null, row.id]);
    await writeAudit(tx, {
      actor,
      entity: "order",
      entityId: code,
      action: "internal_note_saved",
      before: { internal_note: row.internal_note },
      after: { internal_note: note.trim() || null },
      at: now.toISOString(),
    });
    return { ok: true as const };
  });
}

export async function adminNoteRefund(
  code: string,
  note: string,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  const trimmed = note.trim();
  if (trimmed === "") return fail("Catatan pengembalian dana wajib diisi.");
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const row = await tx.get<{ id: number }>("SELECT id FROM orders WHERE code = ?", [code]);
    if (!row) return fail("Pesanan tidak ditemukan.");
    await tx.run("UPDATE orders SET refund_noted_at = ?, refund_note = ? WHERE id = ?", [
      at,
      trimmed,
      row.id,
    ]);
    await writeAudit(tx, {
      actor,
      entity: "order",
      entityId: code,
      action: "refund_noted",
      before: null,
      after: { refund_at: isoDate(new Date(at)), note: trimmed },
      at,
    });
    return { ok: true as const };
  });
}

// Stok (BA-08).

export async function adminAdjustStock(
  productId: number,
  delta: number,
  reason: string,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  if (!Number.isInteger(delta) || delta === 0)
    return fail("Selisih stok harus bilangan bulat selain nol.");
  const trimmed = reason.trim();
  if (trimmed === "") return fail("Alasan penyesuaian stok wajib diisi.");
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const row = await tx.get<{ id: number; stock: number }>(
      "SELECT id, stock FROM products WHERE id = ?",
      [productId],
    );
    if (!row) return fail("Produk tidak ditemukan.");
    const next = row.stock + delta;
    if (next < 0) return fail("Stok tidak boleh negatif.");
    await tx.run("UPDATE products SET stock = ? WHERE id = ?", [next, productId]);
    await tx.run(
      "INSERT INTO stock_movements (id, product_id, delta, reason, order_id, actor, created_at) VALUES (?, ?, ?, 'adjustment', NULL, ?, ?)",
      [crypto.randomUUID(), productId, delta, actor, at],
    );
    await writeAudit(tx, {
      actor,
      entity: "product",
      entityId: String(productId),
      action: "stock_adjusted",
      before: { stock: row.stock },
      after: { stock: next, delta, reason: trimmed },
      at,
    });
    return { ok: true as const };
  });
}

// Produk (AD-18, BA-09).

// Foto bisa berupa URL data (hasil unggah, base64) atau nama berkas lama
// di folder /images/. Batas 1,5 juta karakter ≈ 1 MB biner per foto.
function photoValueError(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const v = value.trim();
  if (v === "") return null;
  if (v.startsWith("data:")) {
    if (v.length > 1_500_000) {
      return "Ukuran foto terlalu besar — maksimal sekitar 1 MB per foto.";
    }
    return null;
  }
  if (v.length > 200) return "Nama berkas foto maksimal 200 karakter.";
  return null;
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "produk"
  );
}

export interface NewProductInput {
  name: string;
  description: string;
  weightGrams: number;
  priceIdr: number;
  resellerPriceIdr?: number | null;
  stock: number;
  photos: PhotoTiers[];
}

// Maksimal foto per produk — wajar untuk galeri katalog kecil.
export const MAX_PRODUCT_PHOTOS = 20;

export type CreateProductResult = { ok: true; productId: number } | { ok: false; error: string };

export async function adminCreateProduct(
  input: NewProductInput,
  actor: string,
  now = new Date(),
): Promise<CreateProductResult> {
  if (input.name.trim() === "") return { ok: false, error: "Nama produk wajib diisi." };
  if (input.description.trim() === "") return { ok: false, error: "Deskripsi wajib diisi." };
  if (!Number.isInteger(input.weightGrams) || input.weightGrams <= 0) {
    return { ok: false, error: "Berat harus bilangan bulat lebih dari nol (gram)." };
  }
  if (!Number.isInteger(input.priceIdr) || input.priceIdr <= 0) {
    return { ok: false, error: "Harga harus rupiah bulat lebih dari nol." };
  }
  if (
    input.resellerPriceIdr != null &&
    (!Number.isInteger(input.resellerPriceIdr) || input.resellerPriceIdr <= 0)
  ) {
    return { ok: false, error: "Harga reseller harus rupiah bulat lebih dari nol (atau kosongkan)." };
  }
  if (!Number.isInteger(input.stock) || input.stock < 0) {
    return { ok: false, error: "Stok awal tidak boleh negatif." };
  }
  if (input.photos.length > MAX_PRODUCT_PHOTOS) {
    return { ok: false, error: `Maksimal ${MAX_PRODUCT_PHOTOS} foto per produk.` };
  }
  for (const photo of input.photos) {
    for (const value of [photo.lg, photo.md, photo.sm]) {
      const photoIssue = photoValueError(value);
      if (photoIssue) return { ok: false, error: photoIssue };
    }
  }
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const created = await tx.get<{ id: number }>(
      "SELECT COALESCE(MAX(id), 0) + 1 AS id FROM products",
      [],
    );
    const productId = created?.id ?? 1;
    // Slug unik dari nama produk.
    const base = slugify(input.name);
    let slug = base;
    for (let i = 2; ; i++) {
      const taken = await tx.get<{ id: number }>("SELECT id FROM products WHERE slug = ?", [slug]);
      if (!taken) break;
      slug = `${base}-${i}`;
    }
    const sortRow = await tx.get<{ next: number }>(
      "SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM products",
      [],
    );
    await tx.run(
      "INSERT INTO products (id, slug, name, description, weight_grams, price_idr, reseller_price_idr, stock, sort_order, is_active, is_best_seller) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)",
      [
        productId,
        slug,
        input.name.trim(),
        input.description.trim(),
        input.weightGrams,
        input.priceIdr,
        input.resellerPriceIdr ?? null,
        input.stock,
        sortRow?.next ?? 1,
      ],
    );
    await insertProductPhotos(tx, productId, input.photos);
    if (input.stock > 0) {
      await tx.run(
        "INSERT INTO stock_movements (id, product_id, delta, reason, order_id, actor, created_at) VALUES (?, ?, ?, 'stock_initial', NULL, ?, ?)",
        [crypto.randomUUID(), productId, input.stock, actor, at],
      );
    }
    await writeAudit(tx, {
      actor,
      entity: "product",
      entityId: String(productId),
      action: "product_created",
      before: null,
      after: {
        slug,
        name: input.name.trim(),
        description: input.description.trim(),
        weight_grams: input.weightGrams,
        price_idr: input.priceIdr,
        stock: input.stock,
        photos: input.photos.length,
      },
      at,
    });
    return { ok: true as const, productId };
  });
}

export async function adminDeleteProduct(
  productId: number,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const row = await tx.get<{
      id: number;
      slug: string;
      name: string;
      description: string;
      weight_grams: number;
      price_idr: number;
      stock: number;
      photo: string | null;
      photo_2: string | null;
      photo_3: string | null;
      sort_order: number;
      is_active: number;
      is_best_seller: number;
    }>(
      "SELECT id, slug, name, description, weight_grams, price_idr, stock, photo, photo_2, photo_3, sort_order, is_active, is_best_seller FROM products WHERE id = ?",
      [productId],
    );
    if (!row) return fail("Produk tidak ditemukan.");
    // Hapus permanen: produk + foto + riwayat stoknya. Item pesanan lama
    // tetap utuh (nama & harga tersimpan saat transaksi).
    await tx.run("DELETE FROM product_photos WHERE product_id = ?", [productId]);
    await tx.run("DELETE FROM stock_movements WHERE product_id = ?", [productId]);
    await tx.run("DELETE FROM products WHERE id = ?", [productId]);
    await writeAudit(tx, {
      actor,
      entity: "product",
      entityId: String(productId),
      action: "product_deleted",
      before: row,
      after: null,
      at,
    });
    return { ok: true as const };
  });
}

// Simpan daftar foto baru sebagai baris product_photos (urut sesuai pilihan)
// beserta turunan 600px/1200px untuk srcset responsif.
async function insertProductPhotos(tx: Db, productId: number, photos: PhotoTiers[]): Promise<void> {
  const dasar = await tx.get<{ n: number | null }>(
    "SELECT MAX(sort_order) AS n FROM product_photos WHERE product_id = ?",
    [productId],
  );
  // Hati-hati: MAX() mengembalikan NULL untuk kelompok kosong, dan 0 adalah
  // urutan yang SAH. `Number(n) || -1` akan mengubah 0 menjadi -1 dan membuat
  // foto berikutnya menimpa sort_order 0 — jadi bedakan null dari 0.
  const tertinggi = dasar?.n == null ? -1 : Number(dasar.n);
  let sort = tertinggi + 1;
  for (const photo of photos) {
    const lg = photo.lg.trim();
    if (lg === "") continue;
    const photoId = await idFotoBerikutnya(tx);
    await tx.run(
      "INSERT INTO product_photos (id, product_id, sort_order, data, data_sm, data_md) VALUES (?, ?, ?, ?, ?, ?)",
      [photoId, productId, sort, lg, photo.sm.trim(), photo.md.trim()],
    );
    sort += 1;
  }
}

export async function adminAddProductPhotos(
  productId: number,
  photos: PhotoTiers[],
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  const items = photos.filter((p) => p.lg.trim() !== "");
  if (items.length === 0) return fail("Pilih minimal satu foto.");
  if (items.length > MAX_PRODUCT_PHOTOS) {
    return fail(`Maksimal ${MAX_PRODUCT_PHOTOS} foto per produk.`);
  }
  for (const photo of items) {
    for (const value of [photo.lg, photo.md, photo.sm]) {
      const photoIssue = photoValueError(value);
      if (photoIssue) return fail(photoIssue);
    }
  }
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const product = await tx.get<{ id: number }>("SELECT id FROM products WHERE id = ?", [
      productId,
    ]);
    if (!product) return fail("Produk tidak ditemukan.");
    const existing = await tx.get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM product_photos WHERE product_id = ?",
      [productId],
    );
    if ((existing?.n ?? 0) + items.length > MAX_PRODUCT_PHOTOS) {
      return fail(`Maksimal ${MAX_PRODUCT_PHOTOS} foto per produk.`);
    }
    const sortRow = await tx.get<{ next: number }>(
      "SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM product_photos WHERE product_id = ?",
      [productId],
    );
    await insertProductPhotos(tx, productId, items);
    await writeAudit(tx, {
      actor,
      entity: "product",
      entityId: String(productId),
      action: "product_photos_added",
      before: null,
      after: { added: items.length, from_sort: sortRow?.next ?? 0 },
      at,
    });
    return { ok: true as const };
  });
}

export async function adminDeleteProductPhoto(
  photoId: number,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const row = await tx.get<{ id: number; product_id: number; sort_order: number; data: string }>(
      "SELECT id, product_id, sort_order, data FROM product_photos WHERE id = ?",
      [photoId],
    );
    if (!row) return fail("Foto tidak ditemukan.");
    await tx.run("DELETE FROM product_photos WHERE id = ?", [photoId]);
    await writeAudit(tx, {
      actor,
      entity: "product",
      entityId: String(row.product_id),
      action: "product_photo_deleted",
      before: {
        photo_id: row.id,
        sort_order: row.sort_order,
        kind: row.data.startsWith("data:") ? "unggahan" : "berkas",
      },
      after: null,
      at,
    });
    return { ok: true as const };
  });
}

export interface ProductPatch {
  isActive?: boolean;
  name?: string;
  description?: string;
  weightGrams?: number;
  priceIdr?: number;
  resellerPriceIdr?: number | null;
  sortOrder?: number;
  isBestSeller?: boolean;
}

export async function adminUpdateProduct(
  productId: number,
  patch: ProductPatch,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  if (patch.name !== undefined && patch.name.trim() === "") return fail("Nama produk wajib diisi.");
  if (patch.description !== undefined && patch.description.trim() === "") {
    return fail("Deskripsi wajib diisi.");
  }
  if (
    patch.weightGrams !== undefined &&
    (!Number.isInteger(patch.weightGrams) || patch.weightGrams <= 0)
  ) {
    return fail("Berat harus bilangan bulat lebih dari nol (gram).");
  }
  if (patch.priceIdr !== undefined && (!Number.isInteger(patch.priceIdr) || patch.priceIdr <= 0)) {
    return fail("Harga harus rupiah bulat lebih dari nol.");
  }
  if (
    patch.resellerPriceIdr !== undefined &&
    patch.resellerPriceIdr !== null &&
    (!Number.isInteger(patch.resellerPriceIdr) || patch.resellerPriceIdr <= 0)
  ) {
    return fail("Harga reseller harus rupiah bulat lebih dari nol (atau kosongkan).");
  }
  if (
    patch.sortOrder !== undefined &&
    (!Number.isInteger(patch.sortOrder) || patch.sortOrder < 0)
  ) {
    return fail("Urutan tampil harus bilangan bulat tidak negatif.");
  }
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const row = await tx.get<{
      id: number;
      name: string;
      description: string;
      weight_grams: number;
      price_idr: number;
      reseller_price_idr: number | null;
      sort_order: number;
      is_active: number;
      is_best_seller: number;
    }>(
      "SELECT id, name, description, weight_grams, price_idr, reseller_price_idr, sort_order, is_active, is_best_seller FROM products WHERE id = ?",
      [productId],
    );
    if (!row) return fail("Produk tidak ditemukan.");
    const after = {
      name: patch.name?.trim() ?? row.name,
      description: patch.description?.trim() ?? row.description,
      weight_grams: patch.weightGrams ?? row.weight_grams,
      price_idr: patch.priceIdr ?? row.price_idr,
      reseller_price_idr:
        patch.resellerPriceIdr === undefined ? row.reseller_price_idr : patch.resellerPriceIdr,
      sort_order: patch.sortOrder ?? row.sort_order,
      is_active: patch.isActive === undefined ? row.is_active : patch.isActive ? 1 : 0,
      is_best_seller:
        patch.isBestSeller === undefined ? row.is_best_seller : patch.isBestSeller ? 1 : 0,
    };
    await tx.run(
      "UPDATE products SET name = ?, description = ?, weight_grams = ?, price_idr = ?, reseller_price_idr = ?, sort_order = ?, is_active = ?, is_best_seller = ? WHERE id = ?",
      [
        after.name,
        after.description,
        after.weight_grams,
        after.price_idr,
        after.reseller_price_idr,
        after.sort_order,
        after.is_active,
        after.is_best_seller,
        productId,
      ],
    );
    await writeAudit(tx, {
      actor,
      entity: "product",
      entityId: String(productId),
      action: "product_updated",
      before: {
        name: row.name,
        description: row.description,
        weight_grams: row.weight_grams,
        price_idr: row.price_idr,
        sort_order: row.sort_order,
        is_active: row.is_active,
        is_best_seller: row.is_best_seller,
      },
      after,
      at,
    });
    return { ok: true as const };
  });
}

// Pengaturan toko (AD-20, BA-10, BA-11).

export const SETTING_KEYS = [
  "store_open",
  "closed_dates",
  "shop_whatsapp",
  "low_stock_threshold",
  "wa_templates",
  "notify_chat_id",
  "order_cutoff_weekday",
  "order_cutoff_time",
  "payment_timeout_minutes",
  "daily_capacity",
  "first_order_promo_enabled",
  "first_order_promo_min_subtotal_idr",
  "first_order_promo_percent",
  "first_order_promo_max_idr",
  "bundling_promo_enabled",
  "bundling_promo_min_subtotal_idr",
  "bundling_promo_percent",
  "bundling_promo_max_idr",
  "reseller_min_subtotal_idr",
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];

export function validateSettings(patch: Record<string, string>): string | null {
  for (const [key, value] of Object.entries(patch)) {
    if (!(SETTING_KEYS as readonly string[]).includes(key)) return `Kunci "${key}" tidak dikenal.`;
    switch (key) {
      case "store_open":
        if (value !== "0" && value !== "1") return "store_open harus 0 atau 1.";
        break;
      case "closed_dates": {
        let parsed: unknown;
        try {
          parsed = JSON.parse(value);
        } catch {
          return "closed_dates harus JSON daftar tanggal.";
        }
        if (
          !Array.isArray(parsed) ||
          parsed.some((d) => typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d))
        ) {
          return "closed_dates harus daftar tanggal YYYY-MM-DD.";
        }
        break;
      }
      case "shop_whatsapp":
        if (!/^\d{8,15}$/.test(value)) return "Nomor WhatsApp harus digit 8–15 (format 62…).";
        break;
      case "low_stock_threshold":
        if (!/^\d+$/.test(value)) return "Ambang stok menipis harus bilangan bulat ≥ 0.";
        break;
      case "wa_templates": {
        let parsed: unknown;
        try {
          parsed = JSON.parse(value);
        } catch {
          return "wa_templates harus JSON.";
        }
        const obj = parsed as Record<string, unknown>;
        if (
          typeof obj !== "object" ||
          obj === null ||
          ["konfirmasi", "tagih_ongkir", "pindah_tanggal"].some((k) => typeof obj[k] !== "string")
        ) {
          return "wa_templates harus memuat konfirmasi, tagih_ongkir, dan pindah_tanggal.";
        }
        if (Object.values(obj).some((v) => typeof v === "string" && v.length > 500)) {
          return "Setiap templat maksimal 500 karakter.";
        }
        break;
      }
      case "order_cutoff_weekday": {
        const n = Number(value);
        if (!Number.isInteger(n) || n < 1 || n > 7) return "Batas pesan (hari) harus 1–7.";
        break;
      }
      case "order_cutoff_time":
        if (!/^\d{2}:\d{2}$/.test(value)) return "Batas pesan (jam) harus HH:MM.";
        break;
      case "payment_timeout_minutes":
      case "daily_capacity":
        if (!/^\d+$/.test(value) || Number(value) < 1) return `${key} harus bilangan bulat ≥ 1.`;
        break;
      case "first_order_promo_enabled":
      case "bundling_promo_enabled":
        if (value !== "0" && value !== "1") return "Status promo harus 0 atau 1.";
        break;
      case "first_order_promo_percent":
      case "bundling_promo_percent": {
        const pct = Number(value);
        if (!Number.isInteger(pct) || pct < 1 || pct > 90) {
          return "Persentase promo harus bilangan bulat 1–90.";
        }
        break;
      }
      case "first_order_promo_min_subtotal_idr":
      case "first_order_promo_max_idr":
      case "bundling_promo_min_subtotal_idr":
      case "bundling_promo_max_idr":
      case "reseller_min_subtotal_idr":
        if (!/^\d+$/.test(value)) return "Nominal promo harus bilangan bulat ≥ 0.";
        break;
      default:
        break;
    }
  }
  return null;
}

export async function adminUpdateSettings(
  patch: Record<string, string>,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  const invalid = validateSettings(patch);
  if (invalid) return fail(invalid);
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const before: Record<string, string> = {};
    for (const key of Object.keys(patch)) {
      const row = await tx.get<{ value: string }>("SELECT value FROM settings WHERE key = ?", [
        key,
      ]);
      before[key] = row?.value ?? "";
      await tx.run(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        [key, patch[key]],
      );
    }
    await writeAudit(tx, {
      actor,
      entity: "settings",
      entityId: Object.keys(patch).sort().join(","),
      action: "settings_updated",
      before,
      after: patch,
      at,
    });
    return { ok: true as const };
  });
}

export async function adminToggleStore(open: boolean, actor: string): Promise<AdminResult> {
  return adminUpdateSettings({ store_open: open ? "1" : "0" }, actor);
}

// Pembacaan data halaman admin.

export interface AdminOrderLine {
  code: string;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  city: string;
  deliveryDate: string;
  courier: string;
  totalIdr: number;
  createdAt: string;
  shippingStatus: string;
  shippingActualIdr: number | null;
  isReseller: boolean;
}

interface AdminOrderRow {
  code: string;
  status: OrderStatus;
  customer_name: string;
  customer_phone: string;
  city: string;
  delivery_date: string;
  courier: string;
  total_idr: number;
  created_at: string;
  shipping_status: string;
  shipping_actual_idr: number | null;
  is_reseller?: number;
}

function toLine(row: AdminOrderRow): AdminOrderLine {
  return {
    code: row.code,
    status: row.status,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    city: row.city,
    deliveryDate: row.delivery_date,
    courier: row.courier,
    totalIdr: row.total_idr,
    createdAt: row.created_at,
    shippingStatus: row.shipping_status,
    shippingActualIdr: row.shipping_actual_idr,
    isReseller: row.is_reseller === 1,
  };
}

export interface OrderFilter {
  status?: string;
  deliveryDate?: string;
  courier?: string;
  shippingStatus?: string;
  channel?: string;
  q?: string;
  page?: number;
}

const PAGE_SIZE = 20;

export async function adminListOrders(filter: OrderFilter): Promise<{
  rows: AdminOrderLine[];
  total: number;
  page: number;
  pages: number;
}> {
  const db = await getDb();
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (filter.status) {
    where.push("status = ?");
    params.push(filter.status);
  }
  if (filter.deliveryDate) {
    where.push("delivery_date = ?");
    params.push(filter.deliveryDate);
  }
  if (filter.courier) {
    where.push("courier = ?");
    params.push(filter.courier);
  }
  if (filter.shippingStatus) {
    // "pending" harus mencakup nilai lama di database (not_booked/booked/
    // billed) karena data lama tidak dimigrasi.
    if (normalizeShippingStatus(filter.shippingStatus) === "pending") {
      where.push("shipping_status <> 'paid'");
    } else {
      where.push("shipping_status = 'paid'");
    }
  }
  if (filter.channel === "reseller") {
    where.push("is_reseller = 1");
  } else if (filter.channel === "retail") {
    where.push("COALESCE(is_reseller, 0) = 0");
  }
  if (filter.q && filter.q.trim() !== "") {
    const q = `%${filter.q.trim()}%`;
    where.push("(code LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR email LIKE ?)");
    params.push(q, q, q, q);
  }
  const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const countRow = await db.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM orders ${clause}`,
    params,
  );
  const total = countRow?.n ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, filter.page ?? 1), pages);
  const rows = await db.all<AdminOrderRow>(
    `SELECT code, status, customer_name, customer_phone, city, delivery_date, courier, total_idr, created_at, shipping_status, shipping_actual_idr, is_reseller
    FROM orders ${clause} ORDER BY created_at DESC, delivery_date ASC LIMIT ? OFFSET ?`,
    [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE],
  );
  return { rows: rows.map(toLine), total, page, pages };
}

export interface AdminOrderDetail extends AdminOrderLine {
  email: string | null;
  address: string;
  lat: number;
  lng: number;
  note: string | null;
  internalNote: string | null;
  subtotalIdr: number;
  discountIdr: number;
  promoLabel: string | null;
  expiresAt: string;
  paidAt: string | null;
  courierBookedAt: string | null;
  packedAt: string | null;
  shippedAt: string | null;
  doneAt: string | null;
  cancelledReason: string | null;
  manualPaidReason: string | null;
  refundNotedAt: string | null;
  refundNote: string | null;
  items: { name: string; priceIdr: number; qty: number }[];
  history: AuditEntry[];
}

export async function adminOrderDetail(code: string): Promise<AdminOrderDetail | null> {
  const db = await getDb();
  const row = await db.get<
    AdminOrderRow & {
      id: number;
      email: string | null;
      address: string;
      lat: number;
      lng: number;
      note: string | null;
      internal_note: string | null;
      subtotal_idr: number;
      discount_idr: number;
      promo_label: string | null;
      expires_at: string;
      paid_at: string | null;
      courier_booked_at: string | null;
      packed_at: string | null;
      shipped_at: string | null;
      done_at: string | null;
      cancelled_reason: string | null;
      manual_paid_reason: string | null;
      refund_noted_at: string | null;
      refund_note: string | null;
    }
  >("SELECT * FROM orders WHERE code = ?", [code]);
  if (!row) return null;
  const items = (
    await db.all<{ name_snapshot: string; price_snapshot: number; qty: number }>(
      "SELECT name_snapshot, price_snapshot, qty FROM order_items WHERE order_id = ?",
      [row.id],
    )
  ).map((item) => ({ name: item.name_snapshot, priceIdr: item.price_snapshot, qty: item.qty }));
  const historyRows = await db.all<{
    id: string;
    actor: string;
    entity: string;
    entity_id: string;
    action: string;
    before_json: string | null;
    after_json: string | null;
    created_at: string;
  }>(
    // Dibatasi: sebelumnya tanpa LIMIT, sehingga satu pesanan yang sering
    // disentuh ikut menarik seluruh riwayatnya pada setiap pemuatan halaman.
    // Riwayat panjang tetap tersedia di halaman Log.
    "SELECT * FROM audit_log WHERE entity = 'order' AND entity_id = ? ORDER BY created_at DESC LIMIT 30",
    [code],
  );
  return {
    ...toLine(row),
    email: row.email,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    note: row.note,
    internalNote: row.internal_note,
    subtotalIdr: row.subtotal_idr,
    discountIdr: row.discount_idr ?? 0,
    promoLabel: row.promo_label ?? null,
    expiresAt: row.expires_at,
    paidAt: row.paid_at,
    courierBookedAt: row.courier_booked_at,
    packedAt: row.packed_at,
    shippedAt: row.shipped_at,
    doneAt: row.done_at,
    cancelledReason: row.cancelled_reason,
    manualPaidReason: row.manual_paid_reason,
    refundNotedAt: row.refund_noted_at,
    refundNote: row.refund_note,
    items,
    history: historyRows.map((h) => ({
      id: h.id,
      actor: h.actor,
      entity: h.entity,
      entityId: h.entity_id,
      action: h.action,
      before: parseJson(h.before_json),
      after: parseJson(h.after_json),
      createdAt: h.created_at,
    })),
  };
}

// Beranda Hari ini (AD-01..AD-04).

export interface TodaySummary {
  needAction: AdminOrderLine[];
  weekend: {
    date: string;
    weekdayName: string;
    orderCount: number;
    packageCount: number;
    perCourier: Record<string, number>;
  }[];
  lowStock: {
    productId: number;
    productName: string;
    stock: number;
    locked: number;
  }[];
  counts: { pending_payment: number; paid: number; packed: number; shipped: number };
  // Ringkasan pendapatan: cukup dua angka (total & hari ini).
  // BA-06: ongkir TIDAK dihitung sebagai pendapatan — ongkir ditagih terpisah
  // ke kurir. "Lunas" memakai total pesanan berbayar termasuk yang sudah
  // selesai, supaya angkanya tidak turun saat pesanan ditandai selesai.
  revenue: {
    /** Omzet seluruh pesanan berbayar, sepanjang waktu. */
    totalIdr: number;
    /** Jumlah pesanan yang membentuk totalIdr. */
    orderCount: number;
    /** Omzet pesanan yang dibuat hari ini (zona Asia/Jakarta). */
    todayIdr: number;
    /** Jumlah pesanan yang membentuk todayIdr. */
    todayCount: number;
  };
  threshold: number;
  storeOpen: boolean;
  openCheckoutDate: string;
}

export async function adminToday(now = new Date()): Promise<TodaySummary> {
  const db = await getDb();
  const settings = await getSettings();
  const threshold = Number(settings.low_stock_threshold ?? "10");

  const needRows = await db.all<AdminOrderRow>(
    `SELECT code, status, customer_name, customer_phone, city, delivery_date, courier, total_idr, created_at, shipping_status, shipping_actual_idr
    FROM orders WHERE status IN ('paid', 'packed', 'shipped') ORDER BY created_at DESC LIMIT 10`,
  );

  // Rekap jadwal kirim mendatang: mencakup akhir pekan terdekat (Sabtu & Minggu)
  // ditambah semua tanggal (termasuk COD hari kerja s.d. 4 minggu ke depan) yang
  // masih memiliki pesanan berstatus dibayar/dikemas (AD-02).
  const dayMs = 86_400_000;
  const weekdaysId = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"] as const;
  const probe = new Date(now.getTime() + 7 * 3_600_000); // zona Asia/Jakarta
  const todayIso = isoDate(probe);
  const windowEndIso = isoDate(new Date(probe.getTime() + 35 * dayMs));

  const targetDates = new Set<string>();
  let weekendCount = 0;
  for (let i = 0; i < 14 && weekendCount < 2; i++) {
    const d = new Date(probe.getTime() + i * dayMs);
    const day = d.getUTCDay();
    if (day === 6 || day === 0) {
      targetDates.add(isoDate(d));
      weekendCount++;
    }
  }

  // Rekap seluruh pesanan aktif dalam satu query gabungan (bukan satu query per pesanan):
  // jumlah kemasan langsung dihitung dari order_items.
  const upcomingRows = await db.all<{ delivery_date: string; courier: string; packages: number }>(
    `SELECT o.delivery_date, o.courier, COALESCE(SUM(oi.qty), 0) AS packages
     FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE o.delivery_date >= ? AND o.delivery_date <= ?
     AND o.status IN ('paid', 'packed')
     GROUP BY o.id`,
    [todayIso, windowEndIso],
  );
  for (const row of upcomingRows) {
    targetDates.add(row.delivery_date);
  }

  const weekend = [...targetDates].sort().map((date) => {
    const rows = upcomingRows.filter((row) => row.delivery_date === date);
    const perCourier: Record<string, number> = {};
    let packageCount = 0;
    for (const row of rows) {
      perCourier[row.courier] = (perCourier[row.courier] ?? 0) + 1;
      packageCount += row.packages;
    }
    const dayIdx = new Date(`${date}T00:00:00Z`).getUTCDay();
    return {
      date,
      weekdayName: weekdaysId[dayIdx],
      orderCount: rows.length,
      packageCount,
      perCourier,
    };
  });

  // Ringkasan pesanan aktif per status (baris ringkasan di beranda).
  const countRows = await db.all<{ status: string; n: number }>(
    `SELECT status, COUNT(*) AS n FROM orders
\t\t WHERE status IN ('pending_payment', 'paid', 'packed', 'shipped')
\t\t GROUP BY status`,
  );
  const counts = { pending_payment: 0, paid: 0, packed: 0, shipped: 0 };
  for (const row of countRows) {
    if (row.status in counts) {
      counts[row.status as keyof typeof counts] = row.n;
    }
  }

  const lowStock = (
    await db.all<{
      product_id: number;
      product_name: string;
      stock: number;
      locked: number;
    }>(
      `SELECT p.id AS product_id, p.name AS product_name, p.stock,
\t\t\t\t(SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
\t\t\t\t WHERE oi.product_id = p.id AND o.status = 'pending_payment') AS locked
\t\t\t FROM products p
\t\t\t WHERE p.is_active = 1
\t\t\t ORDER BY p.stock ASC`,
    )
  )
    .filter((row) => row.stock < threshold)
    .map((row) => ({
      productId: row.product_id,
      productName: row.product_name,
      stock: row.stock,
      locked: row.locked,
    }));

  // Ringkasan pendapatan.
  // Ongkir tidak dihitung (BA-06): total_idr memang sudah tidak memuat ongkir,
  // karena ongkir ditagih terpisah ke kurir (shipping_actual_idr).
  const PAID_STATUSES = "('paid', 'packed', 'shipped', 'done')";
  const revenueTotals = await db.get<{ total: number; n: number }>(
    `SELECT COALESCE(SUM(total_idr), 0) AS total, COUNT(*) AS n
		 FROM orders WHERE status IN ${PAID_STATUSES}`,
  );
  // Batas "hari ini" memakai zona Asia/Jakarta (UTC+7), sama seperti rekap
  // akhir pekan di atas — supaya pesanan pukul 00:30 WIB tidak terhitung
  // sebagai kemarin.
  const jakartaNow = new Date(now.getTime() + 7 * 3_600_000);
  const todayStartUtc = new Date(
    Date.UTC(jakartaNow.getUTCFullYear(), jakartaNow.getUTCMonth(), jakartaNow.getUTCDate()) -
      7 * 3_600_000,
  ).toISOString();
  const revenueToday = await db.get<{ total: number; n: number }>(
    `SELECT COALESCE(SUM(total_idr), 0) AS total, COUNT(*) AS n
		 FROM orders WHERE status IN ${PAID_STATUSES} AND created_at >= ?`,
    [todayStartUtc],
  );

  return {
    needAction: needRows.map(toLine),
    weekend,
    counts,
    lowStock,
    revenue: {
      totalIdr: revenueTotals?.total ?? 0,
      orderCount: revenueTotals?.n ?? 0,
      todayIdr: revenueToday?.total ?? 0,
      todayCount: revenueToday?.n ?? 0,
    },
    threshold,
    storeOpen: settings.store_open !== "0",
    openCheckoutDate: isoDate(now),
  };
}

// Pengiriman (AD-15, AD-16).

// Laporan (AD-21) dan ekspor CSV.

export interface ReportData {
  from: string;
  to: string;
  statusCounts: { status: OrderStatus; n: number }[];
  orderCount: number;
  omzetIdr: number;
  perProduct: { name: string; qty: number; revenueIdr: number }[];
}

export async function adminReport(from: string, to: string): Promise<ReportData> {
  const db = await getDb();
  const statusCounts = await db.all<{ status: OrderStatus; n: number }>(
    "SELECT status, COUNT(*) AS n FROM orders WHERE created_at >= ? AND created_at < ? GROUP BY status",
    [`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`],
  );
  const totals = await db.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM orders WHERE created_at >= ? AND created_at < ?",
    [`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`],
  );
  // BA-06: ongkir tidak masuk total — omzet dari total pesanan saja.
  const omzet = await db.get<{ n: number }>(
    "SELECT COALESCE(SUM(total_idr), 0) AS n FROM orders WHERE status IN ('paid', 'packed', 'shipped', 'done') AND created_at >= ? AND created_at < ?",
    [`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`],
  );
  const perProduct = await db.all<{ name: string; qty: number; revenue: number }>(
    `SELECT oi.name_snapshot AS name, SUM(oi.qty) AS qty, SUM(oi.qty * oi.price_snapshot) AS revenue
\t\t FROM order_items oi JOIN orders o ON o.id = oi.order_id
\t\t WHERE o.created_at >= ? AND o.created_at < ?
\t\t GROUP BY oi.name_snapshot ORDER BY qty DESC`,
    [`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`],
  );
  return {
    from,
    to,
    statusCounts,
    orderCount: totals?.n ?? 0,
    omzetIdr: omzet?.n ?? 0,
    perProduct: perProduct.map((row) => ({
      name: row.name,
      qty: row.qty,
      revenueIdr: row.revenue,
    })),
  };
}

export async function adminOrdersCsvRows(
  from: string,
  to: string,
): Promise<(string | number | null)[][]> {
  const db = await getDb();
  const rows = await db.all<{
    code: string;
    status: string;
    created_at: string;
    customer_name: string;
    customer_phone: string;
    city: string;
    delivery_date: string;
    courier: string;
    shipping_status: string;
    shipping_actual_idr: number | null;
    total_idr: number;
    paid_at: string | null;
  }>(
    `SELECT code, status, created_at, customer_name, customer_phone, city, delivery_date, courier,
\t\t\t shipping_status, shipping_actual_idr, total_idr, paid_at
\t\t FROM orders WHERE created_at >= ? AND created_at < ? ORDER BY created_at`,
    [`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`],
  );
  return rows.map((row) => [
    row.code,
    row.status,
    row.created_at,
    row.customer_name,
    row.customer_phone,
    row.city,
    row.delivery_date,
    row.courier,
    row.shipping_status,
    row.shipping_actual_idr,
    row.total_idr,
    row.paid_at,
  ]);
}

export async function adminLogExported(from: string, to: string, actor: string): Promise<void> {
  const db = await getDb();
  await db.transaction(async (tx) => {
    await writeAudit(tx, {
      actor,
      entity: "export",
      entityId: `${from}..${to}`,
      action: "orders_exported",
      before: null,
      after: { from, to },
      at: new Date().toISOString(),
    });
  });
}

// Log audit (AD-22).

export async function adminLogList(filter: {
  entity?: string;
  action?: string;
  from?: string;
  to?: string;
}): Promise<AuditEntry[]> {
  const db = await getDb();
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (filter.entity) {
    where.push("entity = ?");
    params.push(filter.entity);
  }
  if (filter.action) {
    where.push("action = ?");
    params.push(filter.action);
  }
  if (filter.from) {
    where.push("created_at >= ?");
    params.push(`${filter.from}T00:00:00.000Z`);
  }
  if (filter.to) {
    where.push("created_at <= ?");
    params.push(`${filter.to}T23:59:59.999Z`);
  }
  const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const rows = await db.all<{
    id: string;
    actor: string;
    entity: string;
    entity_id: string;
    action: string;
    before_json: string | null;
    after_json: string | null;
    created_at: string;
  }>(`SELECT * FROM audit_log ${clause} ORDER BY created_at DESC LIMIT 200`, params);
  return rows.map((h) => ({
    id: h.id,
    actor: h.actor,
    entity: h.entity,
    entityId: h.entity_id,
    action: h.action,
    before: parseJson(h.before_json),
    after: parseJson(h.after_json),
    createdAt: h.created_at,
  }));
}

// Log transaksi pembayaran.

export interface TransactionEntry {
  invoiceNumber: string;
  paymentStatus: string;
  checkoutUrl: string | null;
  createdAt: string;
  orderCode: string;
  customerName: string;
  totalIdr: number;
  orderStatus: string;
  paidAt: string | null;
}

// Riwayat pembayaran (tabel payments) digabung pesanan — hanya-baca.
export async function adminTransactionList(filter: {
  paymentStatus?: string;
}): Promise<TransactionEntry[]> {
  const db = await getDb();
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (filter.paymentStatus) {
    where.push("p.status = ?");
    params.push(filter.paymentStatus);
  }
  const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const rows = await db.all<{
    invoice_number: string;
    payment_status: string;
    checkout_url: string | null;
    created_at: string;
    order_code: string;
    customer_name: string;
    total_idr: number;
    order_status: string;
    paid_at: string | null;
  }>(
    `SELECT p.invoice_number, p.status AS payment_status, p.checkout_url, p.created_at, o.code AS order_code, o.customer_name, o.total_idr, o.status AS order_status, o.paid_at FROM payments p JOIN orders o ON o.id = p.order_id ${clause} ORDER BY p.created_at DESC LIMIT 200`,
    params,
  );
  return rows.map((r) => ({
    invoiceNumber: r.invoice_number,
    paymentStatus: r.payment_status,
    checkoutUrl: r.checkout_url,
    createdAt: r.created_at,
    orderCode: r.order_code,
    customerName: r.customer_name,
    totalIdr: r.total_idr,
    orderStatus: r.order_status,
    paidAt: r.paid_at,
  }));
}

export interface AdminResellerRow {
  id: number;
  email: string;
  name: string;
  phone: string | null;
  note: string | null;
  isActive: boolean;
  createdAt: string;
}

export async function adminListResellers(): Promise<AdminResellerRow[]> {
  const db = await getDb();
  const rows = await db.all<{
    id: number;
    email: string;
    name: string;
    phone: string | null;
    note: string | null;
    is_active: number;
    created_at: string;
  }>(
    "SELECT id, email, name, phone, note, is_active, created_at FROM resellers ORDER BY is_active DESC, id DESC",
  );
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    phone: r.phone,
    note: r.note,
    isActive: r.is_active === 1,
    createdAt: r.created_at,
  }));
}

export async function adminCreateReseller(
  input: { email: string; name: string; phone?: string | null; note?: string | null },
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const phone = input.phone?.trim() || null;
  const note = input.note?.trim() || null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 100) {
    return fail("Format email mitra belum benar.");
  }
  if (!name || name.length > 80) {
    return fail("Nama mitra/toko wajib diisi (maks. 80 karakter).");
  }
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const existing = await tx.get<{ id: number }>(
      "SELECT id FROM resellers WHERE LOWER(email) = ?",
      [email],
    );
    if (existing) return fail("Email tersebut sudah terdaftar sebagai reseller.");
    const next = await tx.get<{ id: number }>(
      "SELECT COALESCE(MAX(id), 0) + 1 AS id FROM resellers",
    );
    const id = next?.id ?? 1;
    await tx.run(
      "INSERT INTO resellers (id, email, name, phone, note, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)",
      [id, email, name, phone, note, at],
    );
    await writeAudit(tx, {
      actor,
      entity: "reseller",
      entityId: String(id),
      action: "reseller_created",
      before: null,
      after: { email, name, phone, note, is_active: 1 },
      at,
    });
    return { ok: true as const };
  });
}

export async function adminToggleReseller(
  id: number,
  isActive: boolean,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const row = await tx.get<{ id: number; email: string; is_active: number }>(
      "SELECT id, email, is_active FROM resellers WHERE id = ?",
      [id],
    );
    if (!row) return fail("Reseller tidak ditemukan.");
    const nextVal = isActive ? 1 : 0;
    await tx.run("UPDATE resellers SET is_active = ? WHERE id = ?", [nextVal, id]);
    await writeAudit(tx, {
      actor,
      entity: "reseller",
      entityId: String(id),
      action: "reseller_toggled",
      before: { email: row.email, is_active: row.is_active },
      after: { email: row.email, is_active: nextVal },
      at,
    });
    return { ok: true as const };
  });
}

export async function adminDeleteReseller(
  id: number,
  actor: string,
  now = new Date(),
): Promise<AdminResult> {
  const db = await getDb();
  const at = now.toISOString();
  return db.transaction(async (tx) => {
    const row = await tx.get<{ id: number; email: string; name: string }>(
      "SELECT id, email, name FROM resellers WHERE id = ?",
      [id],
    );
    if (!row) return fail("Reseller tidak ditemukan.");
    await tx.run("DELETE FROM resellers WHERE id = ?", [id]);
    await writeAudit(tx, {
      actor,
      entity: "reseller",
      entityId: String(id),
      action: "reseller_deleted",
      before: row,
      after: null,
      at,
    });
    return { ok: true as const };
  });
}
