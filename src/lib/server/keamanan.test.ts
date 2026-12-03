// Tes penjaga keamanan yang sudah terbukti penting setelah toko live.
//
// Berkas ini mengunci tiga hal yang mudah hilang saat refactor, dan semuanya
// menyangkut uang atau data pribadi pembeli:
//
// 1. Aksi `simulasi` di halaman pesanan menandai pesanan LUNAS tanpa bayar.
//    Dulu dijaga syarat "kunci DOKU kosong", artinya aksi itu hidup kembali
//    begitu kredensial DOKU terhapus — dan itu pernah terjadi.
// 2. Aksi `bayar` memanggil API DOKU tanpa pembatas laju.
// 3. Tidak ada header keamanan sama sekali, sehingga situs bisa di-embed di
//    iframe domain lain (clickjacking pada tombol bayar).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const baca = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("halaman pesanan: tidak ada jalan pintas 'lunas tanpa bayar'", () => {
  it("aksi simulasi tidak ada lagi", () => {
    const isi = baca("src/routes/pesanan/[kode]/+page.server.ts");
    // Isi implementasi, bukan sekadar kata di komentar: aksi SvelteKit muncul
    // sebagai kunci objek `actions`.
    expect(isi).not.toMatch(/^\s*simulasi:\s*async/m);
    expect(isi).not.toContain("markPaidByInvoice(order.code, new Date())");
  });

  it("UI tidak lagi menawarkan tombol simulasi", () => {
    const isi = baca("src/routes/pesanan/[kode]/+page.svelte");
    expect(isi).not.toContain("?/simulasi");
  });
});

describe("aksi bayar dibatasi lajunya", () => {
  it("memakai pembatas sebelum membuat sesi bayar DOKU", () => {
    const isi = baca("src/routes/pesanan/[kode]/+page.server.ts");
    expect(isi).toContain("terlampaui(");
    expect(isi).toContain("BATAS_BAYAR");
    // Pembatas harus muncul SEBELUM panggilan ke DOKU.
    const posisiBatas = isi.indexOf("terlampaui(");
    const posisiDoku = isi.indexOf("createCheckoutPayment(");
    expect(posisiBatas).toBeGreaterThan(-1);
    expect(posisiBatas).toBeLessThan(posisiDoku);
  });
});

describe("header keamanan terpasang di semua respons", () => {
  const hooks = baca("src/hooks.server.ts");

  it("menolak framing (clickjacking)", () => {
    expect(hooks).toContain("X-Frame-Options");
    expect(hooks).toMatch(/frame-ancestors\s+'none'/);
  });

  it("menolak sniffing tipe konten", () => {
    expect(hooks).toContain("X-Content-Type-Options");
    expect(hooks).toContain("nosniff");
  });

  it("memakai CSP dengan default-src 'self'", () => {
    expect(hooks).toContain("Content-Security-Policy");
    expect(hooks).toMatch(/default-src 'self'/);
  });

  it("CSP mengizinkan foto data: URI dan tile peta, tapi tidak membuka semuanya", () => {
    // Foto produk dilayani sebagai data: URI dari /api/foto.
    expect(hooks).toMatch(/"img-src [^"]*data:/);
    // Peta checkout memuat tile sebagai <img> dari host ini. Tanpa izin
    // eksplisit, browser memblokirnya dan peta tampil kosong.
    expect(hooks).toMatch(/"img-src [^"]*https:\/\/tile\.openstreetmap\.org/);
    // Tidak boleh ada wildcard longgar seperti img-src *.
    expect(hooks).not.toMatch(/img-src\s+\*/);
    expect(hooks).not.toMatch(/script-src\s+\*/);
  });
});

describe("rute diagnosis sementara sudah dihapus", () => {
  it("folder src/routes/diagnostics tidak ada lagi", () => {
    const rute = readdirSync(path.join(root, "src/routes"));
    expect(rute).not.toContain("diagnostics");
  });
});
