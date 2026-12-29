// Tes yang membaca HTML HASIL RENDER halaman katalog, bukan kode sumbernya.
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { KartuKatalog } from "#lib/server/db";
import Katalog from "./+page.svelte";

const kartu = (over: Partial<KartuKatalog> = {}): KartuKatalog => ({
  productId: 1,
  productName: "Kurma Sukari 1 kg",
  slug: "sukari-1-kg",
  isBestSeller: false,
  weightGrams: 1000,
  priceIdr: 65000,
  resellerPriceIdr: null,
  stock: 10,
  foto: { id: 1, versi: 3 },
  sold: 0,
  ...over,
});

const html = (data: KartuKatalog[]): string =>
  render(Katalog, { props: { data: { kartu: data } } }).body;

describe("render katalog (SSR)", () => {
  it("stok 0: label Habis tampil, tombol + tidak dirender sama sekali", () => {
    const body = html([kartu({ productId: 99, stock: 0 })]);
    expect(body).toContain("Habis");
    // Bukan sekadar disabled — elemennya harus tidak ada.
    expect(body).not.toContain("<button");
    expect(body).not.toContain("ke keranjang");
  });

  it("stok tersedia: tombol + dirender, tanpa label Habis", () => {
    const body = html([kartu()]);
    expect(body).toContain("<button");
    expect(body).toContain("Tambah Kurma Sukari 1 kg ke keranjang");
    expect(body).not.toContain(">Habis<");
  });

  it("produk tanpa foto: placeholder, tanpa <img>", () => {
    const body = html([kartu({ foto: null })]);
    expect(body).toContain("Belum ada foto");
    expect(body).not.toContain("/api/foto/");
    expect(body).not.toContain("<img");
  });

  it("foto produk dipakai apa adanya (id + versi)", () => {
    const body = html([kartu({ foto: { id: 42, versi: 7 } })]);
    expect(body).toContain("/api/foto/42?v=7");
    expect(body).not.toContain("Belum ada foto");
  });

  it("jumlah card = jumlah produk, termasuk yang habis", () => {
    const body = html([
      kartu({ productId: 1, productName: "Kurma Ajwa 500 gr", stock: 4 }),
      kartu({ productId: 2, productName: "Kurma Ajwa 1 kg", stock: 0 }),
      kartu({ productId: 3, productName: "Kurma Ajwa 3 kg", stock: 9 }),
    ]);
    expect(body.match(/class="kartu[^"]*"/g)?.length).toBe(3);
    expect(body).toContain("Sisa 4");
    expect(body).toContain("Habis");
  });

  it("seluruh card bertaut ke halaman produk itu", () => {
    const body = html([kartu({ slug: "ajwa-3-kg", productName: "Kurma Ajwa 3 kg" })]);
    expect(body).toContain('href="/kurma/ajwa-3-kg"');
    expect(body).toContain('srcset="/api/foto/1?w=600&amp;v=3');
  });
});
