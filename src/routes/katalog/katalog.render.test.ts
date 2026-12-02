// Tes yang membaca HTML HASIL RENDER halaman katalog, bukan kode sumbernya.
//
// Kenapa perlu: keputusan penting ada di markup, dan memeriksa sumber tidak
// membuktikan hasilnya. Contohnya tombol "+" pada varian stok 0 — versi awal
// merender tombol `disabled`, yang secara kode terlihat "sudah ditangani"
// padahal di layar tetap terlihat abu-abu dan mengundang ketukan. Yang
// menentukan adalah apakah elemen <button> benar-benar ada di HTML jadi.
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { KartuKatalog } from "#lib/server/db";
import Katalog from "./+page.svelte";

const kartu = (over: Partial<KartuKatalog> = {}): KartuKatalog => ({
  productId: 1,
  productName: "Kurma Sukari",
  slug: "sukari",
  isBestSeller: false,
  variantId: 1,
  label: "1 kg",
  weightGrams: 1000,
  priceIdr: 65000,
  stock: 10,
  foto: { id: 1, versi: 3 },
  sold: 0,
  ...over,
});

const html = (data: KartuKatalog[]): string =>
  render(Katalog, { props: { data: { kartu: data } } }).body;

describe("render katalog (SSR)", () => {
  it("stok 0: label Habis tampil, tombol + tidak dirender sama sekali", () => {
    const body = html([kartu({ variantId: 99, stock: 0 })]);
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

  it("varian tanpa foto: placeholder, tanpa <img> dan tanpa foto produk", () => {
    const body = html([kartu({ foto: null })]);
    expect(body).toContain("Belum ada foto");
    expect(body).not.toContain("/api/foto/");
    expect(body).not.toContain("<img");
  });

  it("foto varian dipakai apa adanya (id + versi)", () => {
    const body = html([kartu({ foto: { id: 42, versi: 7 } })]);
    expect(body).toContain("/api/foto/42?v=7");
    expect(body).not.toContain("Belum ada foto");
  });

  it("jumlah card = jumlah varian, termasuk yang habis", () => {
    const body = html([
      kartu({ variantId: 1, label: "500 gr", stock: 4 }),
      kartu({ variantId: 2, label: "1 kg", stock: 0 }),
      kartu({ variantId: 3, label: "3 kg", stock: 9 }),
    ]);
    expect(body.match(/class="kartu[^"]*"/g)?.length).toBe(3);
    expect(body).toContain("Sisa 4");
    expect(body).toContain("Habis");
  });

  it("seluruh card bertaut ke halaman produk varian itu", () => {
    const body = html([kartu({ slug: "ajwa", label: "3 kg" })]);
    expect(body).toContain('href="/kurma/ajwa"');
    expect(body).toContain('srcset="/api/foto/1?w=600&amp;v=3');
  });
});
