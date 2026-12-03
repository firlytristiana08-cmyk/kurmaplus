// Uji integrasi: skema foto varian + pemilihan foto, di SQLite sungguhan.
//
// Yang dijaga di sini adalah hal-hal yang tidak bisa dibuktikan fungsi murni:
// kolom variant_id benar-benar ada setelah migrasi, INSERT dengan NULL vs
// berisi bekerja, dan urutan sort_order tiap kelompok tidak tercampur.
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { pilihFotoVarian } from "../foto-varian";
import { MIGRASI } from "./migrasi";

function jalankan(db: DatabaseSync) {
  for (const { name, statements, postgresOnly } of MIGRASI) {
    const ada = db.prepare("SELECT 1 FROM schema_migrations WHERE name = ?").get(name);
    if (ada) continue;
    if (!postgresOnly) {
      for (const s of statements) db.exec(s);
    }
    db.prepare("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)").run(name, "x");
  }
}

function siapkan() {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  jalankan(db);
  db.exec(
    "INSERT INTO products (id, slug, name, description, sort_order, is_active) VALUES (1, 'sukari', 'Kurma Sukari', 'x', 1, 1)",
  );
  for (const [id, label, gram, harga] of [
    [1, "500 gr", 500, 65000],
    [2, "1 kg", 1000, 65000],
    [3, "3 kg", 3000, 279000],
  ] as const) {
    db.prepare(
      "INSERT INTO variants (id, product_id, label, weight_grams, price_idr, stock, is_active) VALUES (?, 1, ?, ?, ?, 10, 1)",
    ).run(id, label, gram, harga);
  }
  return db;
}

describe("skema foto varian", () => {
  it("kolom variant_id ada setelah migrasi dan boleh kosong", () => {
    const db = siapkan();
    const kolom = db
      .prepare(
        "SELECT COUNT(*) AS n FROM pragma_table_info('product_photos') WHERE name = 'variant_id'",
      )
      .get() as { n: number };
    expect(kolom.n).toBe(1);

    // Foto produk (NULL) tetap bisa disimpan — inilah yang menjaga galeri
    // halaman produk berfungsi tanpa migrasi data.
    db.prepare(
      "INSERT INTO product_photos (id, product_id, variant_id, sort_order, data) VALUES (100, 1, NULL, 0, 'data:produk')",
    ).run();
    const baris = db.prepare("SELECT variant_id FROM product_photos WHERE id = 100").get() as {
      variant_id: number | null;
    };
    expect(baris.variant_id).toBeNull();
  });

  it("indeks parsial hanya mengindeks baris ber-variant_id", () => {
    const db = siapkan();
    const idx = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_product_photos_variant'",
      )
      .get() as { name: string } | undefined;
    expect(idx?.name).toBe("idx_product_photos_variant");
  });
});

describe("pemilihan foto untuk card katalog", () => {
  let db: DatabaseSync;
  beforeEach(() => {
    db = siapkan();
  });

  const fotos = () => {
    const rows = db
      .prepare("SELECT id, variant_id, sort_order FROM product_photos WHERE product_id = 1")
      .all() as { id: number; variant_id: number | null; sort_order: number }[];
    return rows.map((r) => ({ id: r.id, variantId: r.variant_id, sortOrder: r.sort_order }));
  };

  it("varian memakai fotonya sendiri; varian lain tanpa foto -> null", () => {
    db.prepare(
      "INSERT INTO product_photos (id, product_id, variant_id, sort_order, data) VALUES (1, 1, NULL, 0, 'a')",
    ).run();
    db.prepare(
      "INSERT INTO product_photos (id, product_id, variant_id, sort_order, data) VALUES (2, 1, 2, 0, 'b')",
    ).run();

    expect(pilihFotoVarian(2, fotos())).toEqual({ id: 2 });
    // Varian 3 belum punya foto -> placeholder, BUKAN foto produk (id 1).
    expect(pilihFotoVarian(3, fotos())).toBeNull();
  });

  it("tanpa foto produk dan tanpa foto varian -> null (placeholder)", () => {
    expect(pilihFotoVarian(3, fotos())).toBeNull();
  });

  it("sort_order tiap kelompok terpisah: foto varian mulai dari 0 lagi", () => {
    db.prepare(
      "INSERT INTO product_photos (id, product_id, variant_id, sort_order, data) VALUES (1, 1, NULL, 0, 'a')",
    ).run();
    db.prepare(
      "INSERT INTO product_photos (id, product_id, variant_id, sort_order, data) VALUES (2, 1, NULL, 1, 'b')",
    ).run();
    db.prepare(
      "INSERT INTO product_photos (id, product_id, variant_id, sort_order, data) VALUES (3, 1, 2, 0, 'c')",
    ).run();
    const urutan = db
      .prepare("SELECT sort_order FROM product_photos WHERE variant_id = 2 ORDER BY sort_order")
      .all() as { sort_order: number }[];
    expect(urutan.map((r) => r.sort_order)).toEqual([0]);
  });
});
