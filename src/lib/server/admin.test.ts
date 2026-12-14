// Tes pintu tulis tunggal Portal Admin (PRD — aturan kode #1..#4):
// perpindahan status, invarian stok & uang, jejak audit, dan validasi.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const tempDir = mkdtempSync(path.join(tmpdir(), "kurmaplus-admin-test-"));
process.env.KURMAPLUS_DATA_DIR = tempDir;
process.env.KURMAPLUS_DB = "sqlite";

const db = await import("./db");
const admin = await import("./admin");

const now = new Date("2026-11-16T10:00:00Z");

async function newOrder(code: string, productId: number, qty: number): Promise<void> {
  const result = await db.createOrder({
    code,
    customerName: "Tes Admin",
    customerPhone: "081200000001",
    address: "Jalan Tes No. 1",
    city: "Jakarta Selatan",
    lat: -6.2,
    lng: 106.8,
    courier: "Grab",
    deliveryDate: "2026-11-21",
    note: null,
    items: [{ productId, qty }],
    now,
    paymentTimeoutMinutes: 60,
  });
  if (!result.ok) throw new Error("gagal membuat pesanan tes");
}

async function auditFor(code: string): Promise<unknown[]> {
  return admin
    .adminLogList({ entity: "order" })
    .then((entries) => entries.filter((entry) => entry.entityId === code));
}

describe("admin: perpindahan status (BA-01..BA-05)", () => {
  beforeAll(async () => {
    await db.getDb();
    await newOrder("TESTAAAA", 1, 1);
  });

  it("menolak lompatan yang tidak sah (pending_payment → packed)", async () => {
    const result = await admin.adminChangeStatus("TESTAAAA", "packed", { actor: "tes" });
    expect(result.ok).toBe(false);
  });

  it("menandai bayar manual wajib beralasan (BA-02)", async () => {
    const noReason = await admin.adminManualPaid("TESTAAAA", "   ", "tes");
    expect(noReason.ok).toBe(false);
    const ok = await admin.adminManualPaid("TESTAAAA", "transfer diterima", "tes");
    expect(ok.ok).toBe(true);
    const detail = await admin.adminOrderDetail("TESTAAAA");
    expect(detail?.status).toBe("paid");
    expect(detail?.manualPaidReason).toBe("transfer diterima");
  });

  it("maju satu langkah dan mencatat waktu + audit", async () => {
    const result = await admin.adminChangeStatus("TESTAAAA", "packed", {
      actor: "tes",
      now,
    });
    expect(result.ok).toBe(true);
    const detail = await admin.adminOrderDetail("TESTAAAA");
    expect(detail?.status).toBe("packed");
    expect(detail?.packedAt).toBe(now.toISOString());
    const audit = await auditFor("TESTAAAA");
    expect(audit.length).toBeGreaterThanOrEqual(2);
  });

  it("koreksi mundur wajib beralasan (BA-01)", async () => {
    const noReason = await admin.adminChangeStatus("TESTAAAA", "paid", { actor: "tes" });
    expect(noReason.ok).toBe(false);
    const ok = await admin.adminChangeStatus("TESTAAAA", "paid", {
      actor: "tes",
      reason: "salah klik",
    });
    expect(ok.ok).toBe(true);
    const detail = await admin.adminOrderDetail("TESTAAAA");
    expect(detail?.status).toBe("paid");
    expect(detail?.packedAt).toBeNull();
  });

  it("membatalkan dari dikemas mengembalikan stok (BA-03)", async () => {
    const before = await db.getSettings();
    expect(before).toBeTruthy();
    await admin.adminChangeStatus("TESTAAAA", "packed", { actor: "tes", now });
    const stockBefore = await productStock(1);
    const result = await admin.adminChangeStatus("TESTAAAA", "cancelled", {
      actor: "tes",
      reason: "pembeli batal",
      restoreStock: true,
    });
    expect(result.ok).toBe(true);
    const stockAfter = await productStock(1);
    expect(stockAfter).toBe(stockBefore + 1);
    const detail = await admin.adminOrderDetail("TESTAAAA");
    expect(detail?.status).toBe("cancelled");
    expect(detail?.cancelledReason).toBe("pembeli batal");
  });

  it("menolak pembatalan dari status dikirim (BA-05)", async () => {
    await newOrder("TESTBBBB", 1, 1);
    await admin.adminManualPaid("TESTBBBB", "tes", "tes");
    await admin.adminChangeStatus("TESTBBBB", "packed", { actor: "tes" });
    await admin.adminChangeStatus("TESTBBBB", "shipped", { actor: "tes" });
    const result = await admin.adminChangeStatus("TESTBBBB", "cancelled", {
      actor: "tes",
      reason: "coba",
    });
    expect(result.ok).toBe(false);
    const detail = await admin.adminOrderDetail("TESTBBBB");
    expect(detail?.status).toBe("shipped");
  });
});

async function productStock(productId: number): Promise<number> {
  const dbi = await db.getDb();
  const row = await dbi.get<{ stock: number }>("SELECT stock FROM products WHERE id = ?", [
    productId,
  ]);
  return row?.stock ?? -1;
}

describe("admin: stok, ongkir, tanggal, pengaturan", () => {
  beforeAll(async () => {
    await db.getDb();
  });

  it("penyesuaian stok bercatatan dan tidak pernah negatif (BA-08)", async () => {
    const noReason = await admin.adminAdjustStock(2, 5, "  ", "tes");
    expect(noReason.ok).toBe(false);
    const tooMuch = await admin.adminAdjustStock(2, -100000, "habis semua", "tes");
    expect(tooMuch.ok).toBe(false);
    const stockBefore = await productStock(2);
    const ok = await admin.adminAdjustStock(2, -2, "koreksi opname", "tes");
    expect(ok.ok).toBe(true);
    expect(await productStock(2)).toBe(stockBefore - 2);
  });

  it("ongkir: nominal divalidasi dan bisa dikonfirmasi (BA-06)", async () => {
    await newOrder("TESTCCCC", 1, 1);
    const badAmount = await admin.adminSetShipping("TESTCCCC", { shippingActualIdr: -5 }, "tes");
    expect(badAmount.ok).toBe(false);

    // Simpan nominal saja: status tetap belum dikonfirmasi.
    const saved = await admin.adminSetShipping("TESTCCCC", { shippingActualIdr: 25000 }, "tes");
    expect(saved.ok).toBe(true);
    expect((await admin.adminOrderDetail("TESTCCCC"))?.shippingStatus).toBe("pending");

    // Satu tombol konfirmasi.
    const ok = await admin.adminSetShipping("TESTCCCC", { shippingStatus: "paid" }, "tes");
    expect(ok.ok).toBe(true);
    const detail = await admin.adminOrderDetail("TESTCCCC");
    expect(detail?.shippingStatus).toBe("paid");
    expect(detail?.shippingActualIdr).toBe(25000);

    // Bisa dibatalkan kembali.
    await admin.adminSetShipping("TESTCCCC", { shippingStatus: "pending" }, "tes");
    expect((await admin.adminOrderDetail("TESTCCCC"))?.shippingStatus).toBe("pending");
  });

  it("ongkir: konfirmasi tanpa nominal ditolak (cegah Rp0 di WhatsApp)", async () => {
    await newOrder("TESTDDDD", 1, 1);
    // Belum ada nominal sama sekali.
    const noAmount = await admin.adminSetShipping("TESTDDDD", { shippingStatus: "paid" }, "tes");
    expect(noAmount.ok).toBe(false);
    // Mengosongkan nominal sambil mengonfirmasi juga ditolak.
    await admin.adminSetShipping("TESTDDDD", { shippingActualIdr: 20000 }, "tes");
    const clearedAmount = await admin.adminSetShipping(
      "TESTDDDD",
      { shippingStatus: "paid", shippingActualIdr: null },
      "tes",
    );
    expect(clearedAmount.ok).toBe(false);
    // Dengan nominal, konfirmasi diterima.
    const ok = await admin.adminSetShipping(
      "TESTDDDD",
      { shippingStatus: "paid", shippingActualIdr: 20000 },
      "tes",
    );
    expect(ok.ok).toBe(true);
    expect((await admin.adminOrderDetail("TESTDDDD"))?.shippingStatus).toBe("paid");
  });

  it("ongkir: klik tanpa perubahan tidak menambah baris audit", async () => {
    await newOrder("TESTEEEE", 1, 1);
    await admin.adminSetShipping("TESTEEEE", { shippingActualIdr: 30000 }, "tes");
    const before = (await auditFor("TESTEEEE")).length;
    // Aksi yang sama persis diulang: nilai tidak berubah.
    const again = await admin.adminSetShipping("TESTEEEE", { shippingActualIdr: 30000 }, "tes");
    expect(again.ok).toBe(true);
    expect((await auditFor("TESTEEEE")).length).toBe(before);
    // Perubahan nyata tetap tercatat.
    await admin.adminSetShipping("TESTEEEE", { shippingActualIdr: 35000 }, "tes");
    expect((await auditFor("TESTEEEE")).length).toBe(before + 1);
  });

  it("ongkir: nilai lama di database dianggap belum dikonfirmasi", async () => {
    // Data lama (not_booked/booked/billed) tidak dimigrasi; normalisasi harus
    // memperlakukannya sebagai "pending" agar tidak perlu mengubah database.
    expect(admin.normalizeShippingStatus("not_booked")).toBe("pending");
    expect(admin.normalizeShippingStatus("booked")).toBe("pending");
    expect(admin.normalizeShippingStatus("billed")).toBe("pending");
    expect(admin.normalizeShippingStatus("paid")).toBe("paid");
    expect(admin.normalizeShippingStatus(null)).toBe("pending");
  });

  it("pindah tanggal Grab/Gojek hanya Sabtu/Minggu, COD boleh hari kerja, dengan catatan (BA-07)", async () => {
    const weekday = await admin.adminMoveDelivery("TESTCCCC", "2026-11-18", "rabu", "tes");
    expect(weekday.ok).toBe(false);
    const noNote = await admin.adminMoveDelivery("TESTCCCC", "2026-11-22", "", "tes");
    expect(noNote.ok).toBe(false);
    const ok = await admin.adminMoveDelivery("TESTCCCC", "2026-11-22", "permintaan pembeli", "tes");
    expect(ok.ok).toBe(true);
    const detail = await admin.adminOrderDetail("TESTCCCC");
    expect(detail?.deliveryDate).toBe("2026-11-22");

    await db.createOrder({
      code: "TESTCOD1",
      customerName: "Tes COD",
      customerPhone: "081200000002",
      address: "Jalan Tes No. 2",
      city: "Jakarta Selatan",
      lat: -6.2,
      lng: 106.8,
      courier: "COD",
      deliveryDate: "2026-11-17",
      note: null,
      items: [{ productId: 1, qty: 1 }],
      now,
      paymentTimeoutMinutes: 60,
    });
    const codMove = await admin.adminMoveDelivery("TESTCOD1", "2026-11-19", "minta Kamis", "tes");
    expect(codMove.ok).toBe(true);
    expect((await admin.adminOrderDetail("TESTCOD1"))?.deliveryDate).toBe("2026-11-19");
  });

  it("pengaturan tervalidasi dan tercatat di audit (AD-20, BA-12)", async () => {
    const badTemplate = await admin.adminUpdateSettings(
      { wa_templates: '{"konfirmasi":42}' },
      "tes",
    );
    expect(badTemplate.ok).toBe(false);
    const ok = await admin.adminUpdateSettings(
      {
        low_stock_threshold: "12",
        wa_templates: JSON.stringify({
          konfirmasi: "Halo {nama}",
          tagih_ongkir: "Ongkir {nominal}",
          pindah_tanggal: "Pindah {tanggal}",
        }),
      },
      "tes",
    );
    expect(ok.ok).toBe(true);
    const settings = await db.getSettings();
    expect(settings.low_stock_threshold).toBe("12");
  });

  it("tutup toko menonaktifkan checkout (BA-10)", async () => {
    const ok = await admin.adminToggleStore(false, "tes");
    expect(ok.ok).toBe(true);
    const settings = await db.getSettings();
    expect(settings.store_open).toBe("0");
    await admin.adminToggleStore(true, "tes");
  });

  it("beranda: stok menipis memakai ambang pengaturan (AD-03)", async () => {
    const today = await admin.adminToday(new Date("2026-11-16T02:00:00Z"));
    expect(today.threshold).toBe(12);
    expect(today.lowStock.length).toBeGreaterThan(0);
    expect(today.lowStock.every((row) => row.stock < 12)).toBe(true);
  });

  it("beranda: rekap jadwal mendatang mencakup pesanan COD hari kerja (AD-02)", async () => {
    await admin.adminManualPaid("TESTCOD1", "cek mutasi", "tes");
    const today = await admin.adminToday(new Date("2026-11-16T02:00:00Z"));
    const codDay = today.weekend.find((entry) => entry.date === "2026-11-19");
    expect(codDay).toBeDefined();
    expect(codDay?.weekdayName).toBe("Kamis");
    expect(codDay?.orderCount).toBe(1);
    expect(codDay?.perCourier.COD).toBe(1);
  });

  it("beranda: pendapatan hanya menghitung pesanan lunas (tanpa ongkir)", async () => {
    const today = await admin.adminToday(new Date("2026-11-16T02:00:00Z"));
    const rev = today.revenue;

    // Ringkasan pendapatan sengaja hanya dua angka: total dan hari ini.
    expect(rev.totalIdr).toBeGreaterThan(0);
    expect(rev.orderCount).toBeGreaterThan(0);
    expect(rev.todayIdr).toBeLessThanOrEqual(rev.totalIdr);
    expect(rev).not.toHaveProperty("inProgressIdr");
    expect(rev).not.toHaveProperty("last30Idr");

    // "Lunas" mencakup pesanan selesai juga, jadi tidak boleh turun saat
    // pesanan berpindah dari dikirim ke selesai.
    const dbi = await db.getDb();
    const semua = await dbi.get<{ total: number }>(
      "SELECT COALESCE(SUM(total_idr), 0) AS total FROM orders WHERE status IN ('paid', 'packed', 'shipped', 'done')",
    );
    expect(rev.totalIdr).toBe(semua?.total ?? 0);
  });

  it("beranda: pesanan belum bayar/kedaluwarsa TIDAK dihitung pendapatan", async () => {
    // Buat pesanan yang tidak dibayar, lalu pastikan angka pendapatan tidak naik.
    const sebelum = (await admin.adminToday(new Date("2026-11-16T02:00:00Z"))).revenue.totalIdr;
    await newOrder("BELUMBAY1", 1, 1);
    const sesudah = (await admin.adminToday(new Date("2026-11-16T02:00:00Z"))).revenue.totalIdr;
    expect(sesudah).toBe(sebelum);
  });

  it("beranda: batas 'hari ini' memakai zona Asia/Jakarta (UTC+7)", async () => {
    // 2026-11-16T17:30Z = 17 Nov 00:30 WIB → harus dihitung sebagai "hari ini"
    // saat sekarang 2026-11-17T01:00Z, bukan sebagai kemarin.
    const sekarang = new Date("2026-11-17T01:00:00Z");
    const rev = (await admin.adminToday(sekarang)).revenue;
    const dbi = await db.getDb();
    // Pesanan dibuat pada 16 Nov 17:30Z masuk hari ini (WIB 17 Nov).
    const batas = await dbi.get<{ total: number }>(
      "SELECT COALESCE(SUM(total_idr), 0) AS total FROM orders WHERE status IN ('paid','packed','shipped','done') AND created_at >= '2026-11-16T17:00:00.000Z'",
    );
    expect(rev.todayIdr).toBe(batas?.total ?? 0);
  });

  it("laporan menghitung omzet tanpa ongkir (AD-21, BA-06)", async () => {
    const report = await admin.adminReport("2026-11-01", "2026-11-30");
    expect(report.orderCount).toBeGreaterThan(0);
    expect(report.omzetIdr).toBeGreaterThan(0);
  });

  it("seed database baru: foto produk legacy tersalin ke galeri", async () => {
    const dbi = await db.getDb();
    const rows = await dbi.all<{ data: string }>(
      "SELECT data FROM product_photos WHERE product_id = 1 ORDER BY sort_order, id",
      [],
    );
    expect(rows.map((row) => row.data)).toEqual(["sukari.webp", "sukari-2.webp", "sukari-3.webp"]);
  });

  it("produk: tambah & hapus permanen — riwayat pesanan tetap utuh", async () => {
    const created = await admin.adminCreateProduct(
      {
        name: "Produk Tes Hapus",
        description: "Hanya untuk tes.",
        weightGrams: 1000,
        priceIdr: 50000,
        stock: 2,
        photos: [{ sm: "", md: "", lg: "data:image/webp;base64,AAAA" }],
      },
      "tes",
      now,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await newOrder("TESTHPS1", created.productId, 1);
    const removed = await admin.adminDeleteProduct(created.productId, "tes", now);
    expect(removed.ok).toBe(true);
    const detail = await admin.adminOrderDetail("TESTHPS1");
    expect(detail?.items.length).toBe(1);
    expect((detail?.items[0].name ?? "").length).toBeGreaterThan(0);
    const again = await admin.adminDeleteProduct(created.productId, "tes", now);
    expect(again.ok).toBe(false);
  });
});

describe("admin: manajemen detail & foto produk", () => {
  beforeAll(async () => {
    await db.getDb();
  });

  // Penghapusan direktori tes hanya sekali di akhir berkas — menghapus di
  // tengah membuat koneksi SQLite tersisa menjadi read-only.
  afterAll(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("detail produk, berat, dan harga bisa diubah dan tercatat di audit", async () => {
    const ok = await admin.adminUpdateProduct(
      1,
      {
        name: "Kurma Sukari Premium",
        description: "Deskripsi baru hasil suntingan admin.",
        weightGrams: 1200,
        priceIdr: 70000,
        sortOrder: 7,
        isBestSeller: true,
      },
      "tes",
      now,
    );
    expect(ok.ok).toBe(true);
    const dbi = await db.getDb();
    const row = await dbi.get<{
      name: string;
      description: string;
      weight_grams: number;
      price_idr: number;
      sort_order: number;
      is_best_seller: number;
    }>(
      "SELECT name, description, weight_grams, price_idr, sort_order, is_best_seller FROM products WHERE id = 1",
      [],
    );
    expect(row?.name).toBe("Kurma Sukari Premium");
    expect(row?.weight_grams).toBe(1200);
    expect(row?.price_idr).toBe(70000);
    expect(row?.sort_order).toBe(7);
    expect(row?.is_best_seller).toBe(1);
    const added = await admin.adminAddProductPhotos(
      1,
      [{ sm: "", md: "", lg: "data:image/webp;base64,AAAA" }],
      "tes",
      now,
    );
    expect(added.ok).toBe(true);
    const photo = await dbi.get<{ id: number; data: string }>(
      "SELECT id, data FROM product_photos WHERE product_id = 1 ORDER BY id DESC LIMIT 1",
      [],
    );
    expect(photo?.data).toBe("data:image/webp;base64,AAAA");
    const removedPhoto = await admin.adminDeleteProductPhoto(photo?.id ?? 0, "tes", now);
    expect(removedPhoto.ok).toBe(true);
    const invalid = await admin.adminUpdateProduct(1, { name: "  " }, "tes", now);
    expect(invalid.ok).toBe(false);
    const badWeight = await admin.adminUpdateProduct(1, { weightGrams: 0 }, "tes", now);
    expect(badWeight.ok).toBe(false);
  });

  it("daftar pesanan: paling baru di atas (created_at DESC)", async () => {
    const lama = new Date("2026-11-15T08:00:00Z");
    const baru = new Date("2026-11-15T09:30:00Z");
    for (const [code, at] of [
      ["TESTSORT1", lama],
      ["TESTSORT2", baru],
    ] as const) {
      const created = await db.createOrder({
        code,
        customerName: "Uji Urutan",
        customerPhone: "081200000009",
        address: "Jalan Urutan No. 9",
        city: "Jakarta Selatan",
        lat: -6.2,
        lng: 106.8,
        courier: "Grab",
        deliveryDate: "2026-11-21",
        note: null,
        items: [{ productId: 1, qty: 1 }],
        now: at,
        paymentTimeoutMinutes: 60,
      });
      if (!created.ok) throw new Error("gagal membuat pesanan urutan");
    }
    const list = await admin.adminListOrders({ page: 1 });
    const kode = list.rows.map((row) => row.code);
    // Yang dibuat lebih baru harus muncul lebih atas.
    expect(kode.indexOf("TESTSORT2")).toBeLessThan(kode.indexOf("TESTSORT1"));
    // Seluruh baris terurut menurun menurut createdAt.
    const waktu = list.rows.map((row) => row.createdAt);
    expect(waktu).toEqual([...waktu].sort().reverse());
  });

  it("foto baru bertambah urut sort_order tanpa menimpa foto sebelumnya", async () => {
    const dbi = await db.getDb();
    const foto = (nama: string) => ({ sm: "", md: "", lg: `data:image/webp;base64,${nama}` });
    const ok = await admin.adminAddProductPhotos(1, [foto("VV"), foto("WW")], "tes", now);
    expect(ok.ok).toBe(true);

    const rows = await dbi.all<{ sort_order: number }>(
      "SELECT sort_order FROM product_photos WHERE product_id = 1 ORDER BY sort_order, id",
      [],
    );
    expect(rows.map((r) => r.sort_order)).toEqual([0, 1, 2, 3, 4]);
  });

  it("pengaturan promo pemesan pertama dan bundling bisa disimpan", async () => {
    const res = await admin.adminUpdateSettings(
      {
        first_order_promo_enabled: "1",
        first_order_promo_percent: "50",
        first_order_promo_max_idr: "15000",
        bundling_promo_enabled: "1",
        bundling_promo_min_subtotal_idr: "150000",
        bundling_promo_percent: "10",
        bundling_promo_max_idr: "20000",
      },
      "tes",
      now,
    );
    expect(res.ok).toBe(true);
    const settings = await db.getSettings();
    expect(settings.first_order_promo_enabled).toBe("1");
    expect(settings.bundling_promo_min_subtotal_idr).toBe("150000");
  });
});
