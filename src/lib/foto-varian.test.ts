import { describe, expect, it } from "vitest";
import { pilihFotoVarian } from "./foto-varian";

const foto = (id: number, variantId: number | null, sortOrder = 0) => ({
  id,
  variantId,
  sortOrder,
});

describe("pilihFotoVarian", () => {
  it("memakai foto milik varian itu sendiri", () => {
    const fotos = [foto(1, null), foto(2, 7), foto(3, 8)];
    expect(pilihFotoVarian(7, fotos)).toEqual({ id: 2 });
  });

  it("tidak meminjam foto varian LAIN", () => {
    // Kemasan 3 kg berbeda dari 1 kg; memakai foto yang salah menyesatkan
    // pembeli, jadi lebih baik placeholder.
    const fotos = [foto(2, 7, 0), foto(3, 8, 0)];
    expect(pilihFotoVarian(9, fotos)).toBeNull();
  });

  it("varian tanpa foto TIDAK memakai foto produk -> null", () => {
    // Foto level produk hanya untuk galeri halaman produk. Memakainya di
    // card membuat semua ukuran tampil dengan gambar yang sama.
    const fotos = [foto(5, null, 1), foto(1, null, 0)];
    expect(pilihFotoVarian(7, fotos)).toBeNull();
  });

  it("mengembalikan null bila tidak ada foto sama sekali", () => {
    expect(pilihFotoVarian(7, [])).toBeNull();
  });

  it("foto produk tidak pernah menang atas placeholder", () => {
    const fotos = [foto(1, null, 0), foto(2, 8, 0)];
    // Varian 7 tidak punya foto; varian 8 punya. Foto varian 8 bukan hak 7.
    expect(pilihFotoVarian(7, fotos)).toBeNull();
  });

  it("dua foto pada sortOrder sama dipilih yang id-nya kecil (stabil)", () => {
    const fotos = [foto(9, 7, 0), foto(4, 7, 0)];
    expect(pilihFotoVarian(7, fotos)?.id).toBe(4);
  });

  it("sortOrder terkecil menang di antara foto varian yang sama", () => {
    const fotos = [foto(4, 7, 2), foto(3, 7, 1), foto(9, 7, 0)];
    expect(pilihFotoVarian(7, fotos)?.id).toBe(9);
  });

  it("hanya foto milik produk -> null untuk semua varian", () => {
    const fotos = [foto(1, null, 0), foto(2, null, 1)];
    expect(pilihFotoVarian(7, fotos)).toBeNull();
    expect(pilihFotoVarian(8, fotos)).toBeNull();
  });
});
