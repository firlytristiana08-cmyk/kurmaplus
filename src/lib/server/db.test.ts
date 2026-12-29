import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const tempDir = mkdtempSync(path.join(tmpdir(), "kurmaplus-test-"));
process.env.KURMAPLUS_DATA_DIR = tempDir;
// Tes memakai database lokal supaya deterministik tanpa jaringan.
process.env.KURMAPLUS_DB = "sqlite";

const db = await import("./db");
const admin = await import("./admin");

const now = new Date("2026-11-11T10:00:00Z");

function makeOrder(code: string, productId: number, qty: number) {
  return db.createOrder({
    code,
    customerName: "Budi Santoso",
    customerPhone: "6281234567890",
    address: "Jalan Kenanga 12",
    city: "Kota Depok",
    lat: -6.4,
    lng: 106.8,
    courier: "Grab",
    deliveryDate: "2026-11-14",
    note: null,
    items: [{ productId, qty }],
    now,
    paymentTimeoutMinutes: 60,
  });
}

describe("db: stok, pembayaran, kedaluwarsa (BR-09, BR-11..BR-13, FR-09..FR-13)", () => {
  beforeAll(async () => {
    await db.getDb();
  });

  afterAll(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("mengunci stok saat pesanan dibuat", async () => {
    const before = (await db.getProductBySlug("sukari-1-kg"))?.stock ?? -1;
    const result = await makeOrder("ORDER001", 1, 2);
    expect(result.ok).toBe(true);
    const after = (await db.getProductBySlug("sukari-1-kg"))?.stock ?? -1;
    expect(after).toBe(before - 2);
  });

  it("jejak stok lock_order menunjuk ke pesanan (bukan NULL)", async () => {
    // Regresi: dulu stock_movements dicatat SEBELUM orders ada, sehingga
    // order_id selalu NULL dan jejak stok tidak bisa ditelusuri ke pesanannya.
    const db2 = await db.getDb();
    const rows = await db2.all<{ order_id: number | null; delta: number; reason: string }>(
      "SELECT order_id, delta, reason FROM stock_movements WHERE reason = 'lock_order'",
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.order_id).not.toBeNull();
      expect(row.delta).toBeLessThan(0);
    }
  });

  it("menolak pesanan saat stok kurang dan tidak mengubah stok", async () => {
    const before = (await db.getProductBySlug("ajwa-3-kg"))?.stock ?? -1;
    const result = await makeOrder("ORDER002", 5, before + 1);
    expect(result).toMatchObject({ ok: false, reason: "stock" });
    const after = (await db.getProductBySlug("ajwa-3-kg"))?.stock ?? -1;
    expect(after).toBe(before);
  });

  it("ongkir tidak bisa lunas tanpa nominal (dan dilewati bila nominal sudah diisi)", async () => {
    // Regresi dari data nyata: pesanan 7TLDJK2K & QPJF98TW berstatus ongkir
    // "paid" padahal nominalnya NULL, sehingga templat "Tagih ongkir"
    // mengirim "ongkir sebesar Rp0". Aturan ini harus menolak sejak awal.
    const ditolak = await admin.adminSetShipping("ORDER001", { shippingStatus: "paid" }, "admin");
    expect(ditolak).toMatchObject({ ok: false });
    expect(db.getOrderByCode).toBeTypeOf("function");

    // Nominal diisi lebih dulu → konfirmasi lunas diterima.
    const diterima = await admin.adminSetShipping(
      "ORDER001",
      { shippingActualIdr: 25000, shippingStatus: "paid" },
      "admin",
    );
    expect(diterima).toMatchObject({ ok: true });

    // Nominal tidak bisa dikosongkan selama status masih lunas.
    const dikosongkan = await admin.adminSetShipping(
      "ORDER001",
      { shippingActualIdr: null },
      "admin",
    );
    expect(dikosongkan).toMatchObject({ ok: false });
  });

  it("status berubah sekali walau notifikasi berulang", async () => {
    expect(await db.markPaidByInvoice("ORDER001", now)).toBe(true);
    expect(await db.markPaidByInvoice("ORDER001", now)).toBe(false);
    expect((await db.getOrderByCode("ORDER001"))?.status).toBe("paid");
  });

  it("event webhook ganda hanya diproses sekali", async () => {
    expect(await db.recordWebhookEvent("req-duplikat", now)).toBe(true);
    expect(await db.recordWebhookEvent("req-duplikat", now)).toBe(false);
  });

  it("pesanan kedaluwarsa mengembalikan stok", async () => {
    const before = (await db.getProductBySlug("algeria-madu-1-kg"))?.stock ?? -1;
    const result = await makeOrder("ORDER003", 7, 3);
    expect(result.ok).toBe(true);
    expect((await db.getProductBySlug("algeria-madu-1-kg"))?.stock).toBe(before - 3);

    const future = new Date("2026-11-11T12:00:00Z");
    expect(await db.expireStaleOrders(future)).toBe(1);
    expect((await db.getOrderByCode("ORDER003"))?.status).toBe("expired");
    expect((await db.getProductBySlug("algeria-madu-1-kg"))?.stock).toBe(before);
  });

  it("notifikasi kedaluwarsa DOKU menutup pesanan yang masih menunggu bayar", async () => {
    const before = (await db.getProductBySlug("ajwa-500-gr"))?.stock ?? -1;
    const result = await makeOrder("ORDER004", 3, 2);
    expect(result.ok).toBe(true);
    // Lunas tidak boleh diturunkan oleh notifikasi kedaluwarsa.
    expect(await db.expireOrderByInvoice("ORDER001", now)).toBe(false);
    expect((await db.getOrderByCode("ORDER001"))?.status).toBe("paid");
    expect(await db.expireOrderByInvoice("ORDER004", now)).toBe(true);
    expect((await db.getOrderByCode("ORDER004"))?.status).toBe("expired");
    expect((await db.getProductBySlug("ajwa-500-gr"))?.stock).toBe(before);
    // Idempoten: notifikasi kedua tidak mengubah apa pun.
    expect(await db.expireOrderByInvoice("ORDER004", now)).toBe(false);
  });

  it("lacak hanya cocok dengan kode dan 4 digit terakhir WhatsApp", async () => {
    expect((await db.findOrderByCodeAndPhoneTail("ORDER001", "7890"))?.code).toBe("ORDER001");
    expect(await db.findOrderByCodeAndPhoneTail("ORDER001", "0000")).toBeNull();
    expect(await db.findOrderByCodeAndPhoneTail("TIDAKADA", "7890")).toBeNull();
  });

  it("promo pemesan pertama hanya berlaku 1x per nomor WA, device, dan IP 24 jam", async () => {
    const promoConfig = { enabled: true, minSubtotalIdr: 0, percent: 50, maxDiscountIdr: 15_000 };
    const baseInput = {
      customerName: "Pembeli Promo",
      address: "Jalan Promo No. 1",
      city: "Kota Depok",
      lat: -6.4,
      lng: 106.8,
      courier: "Grab" as const,
      deliveryDate: "2026-11-15",
      note: null,
      items: [{ productId: 1, qty: 1 }],
      now,
      paymentTimeoutMinutes: 60,
      promoConfig,
    };

    const first = await db.createOrder({
      ...baseInput,
      code: "PROMO001",
      customerPhone: "6281999888777",
      deviceId: "dev-promo-1",
      clientIp: "203.0.113.10",
    });
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.discountIdr).toBe(15_000);
      expect(first.totalIdr).toBe(50_000);
    }

    // Nomor WA sama (beda device & IP) -> tidak dapat promo
    const samePhone = await db.createOrder({
      ...baseInput,
      code: "PROMO002",
      customerPhone: "6281999888777",
      deviceId: "dev-promo-2",
      clientIp: "203.0.113.11",
    });
    expect(samePhone.ok).toBe(true);
    if (samePhone.ok) expect(samePhone.discountIdr).toBe(0);

    // Device sama (beda WA & IP) -> tidak dapat promo
    const sameDevice = await db.createOrder({
      ...baseInput,
      code: "PROMO003",
      customerPhone: "6281999888778",
      deviceId: "dev-promo-1",
      clientIp: "203.0.113.12",
    });
    expect(sameDevice.ok).toBe(true);
    if (sameDevice.ok) expect(sameDevice.discountIdr).toBe(0);

    // IP sama dalam 24 jam (beda WA & device) -> tidak dapat promo
    const sameIp = await db.createOrder({
      ...baseInput,
      code: "PROMO004",
      customerPhone: "6281999888779",
      deviceId: "dev-promo-3",
      clientIp: "203.0.113.10",
    });
    expect(sameIp.ok).toBe(true);
    if (sameIp.ok) expect(sameIp.discountIdr).toBe(0);
  });

  it("menerapkan promo bundling hanya jika >= minSubtotal dan min. 2 varian produk berbeda", async () => {
    const products = await db.listProducts();
    const g500 = products.find((p) => p.weightGrams === 500);
    const g1000 = products.find((p) => p.weightGrams === 1000);
    if (!g500 || !g1000) throw new Error("Produk uji 500g dan 1kg tidak ditemukan");

    const bundlingConfig = {
      enabled: true,
      minSubtotalIdr: 150_000,
      percent: 10,
      maxDiscountIdr: 20_000,
    };

    const base = {
      customerName: "Pembeli Bundling",
      customerPhone: "6281777666555",
      email: "bundling@example.com",
      address: "Jl. Raya No. 2",
      city: "Jakarta Timur",
      lat: -6.34,
      lng: 106.88,
      courier: "Grab" as const,
      deliveryDate: "2026-06-13",
      note: null,
      now: new Date("2026-06-10T10:00:00Z"),
      paymentTimeoutMinutes: 60,
      bundlingConfig,
    };

    // Hanya 1 jenis gramasi walau subtotal >= 150rb -> tidak dapat promo
    const singleType = await db.createOrder({
      ...base,
      code: "BND001",
      items: [{ productId: g1000.id, qty: 3 }],
    });
    expect(singleType.ok).toBe(true);
    if (singleType.ok) expect(singleType.discountIdr).toBe(0);

    // 2 jenis gramasi berbeda dan subtotal >= 150rb -> dapat promo bundling
    const validBundle = await db.createOrder({
      ...base,
      code: "BND002",
      items: [
        { productId: g500.id, qty: 2 },
        { productId: g1000.id, qty: 2 },
      ],
    });
    expect(validBundle.ok).toBe(true);
    if (validBundle.ok) {
      expect(validBundle.discountIdr).toBeGreaterThan(0);
      expect(validBundle.promoLabel).toContain("Promo Bundling");
    }
  });

  it("pesanan reseller memakai reseller_price_idr dan menonaktifkan promo retail", async () => {
    const conn = await db.getDb();
    await conn.run("UPDATE products SET reseller_price_idr = 50000 WHERE id = 1");
    await conn.run(
      "INSERT INTO resellers (id, email, name, phone, note, is_active, created_at) VALUES (1, 'mitra@toko.id', 'Toko Mitra', '62811111111', NULL, 1, ?)",
      [now.toISOString()],
    );
    const found = await db.findActiveResellerByEmail("MITRA@TOKO.ID");
    expect(found?.name).toBe("Toko Mitra");

    const res = await db.createOrder({
      code: "B2B00001",
      customerName: "Toko Mitra",
      customerPhone: "62811111111",
      email: "mitra@toko.id",
      address: "Jalan Mitra No. 1",
      city: "Kota Bekasi",
      lat: -6.24,
      lng: 106.99,
      courier: "Grab",
      deliveryDate: "2026-11-15",
      note: null,
      items: [{ productId: 1, qty: 2 }],
      now,
      paymentTimeoutMinutes: 60,
      promoConfig: { enabled: true, minSubtotalIdr: 0, percent: 50, maxDiscountIdr: 25_000 },
      isReseller: true,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.totalIdr).toBe(100_000);
      expect(res.discountIdr).toBe(0);
      expect(res.promoLabel).toBeNull();
    }
  });
});
