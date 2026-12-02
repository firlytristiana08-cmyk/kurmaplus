// Foto untuk card katalog: satu card = satu varian, dan setiap varian punya
// fotonya sendiri.
//
// Aturan pemilihan:
//
//   1. Foto milik varian itu (variant_id = varian).
//   2. Tidak ada -> null, card menampilkan placeholder "Belum ada foto".
//
// Kenapa TIDAK memakai foto produk sebagai cadangan: foto level produk adalah
// foto generik untuk halaman produk, bukan foto kemasan ukuran tertentu. Kalau
// dipakai sebagai cadangan, Sukari 1 kg, 3 kg, dan 5 kg akan tampil dengan
// gambar yang sama persis — pembeli mengira ketiganya barang yang sama dan
// tidak bisa membedakan kemasan. Placeholder yang jujur lebih baik: ia
// memberi tahu pemilik toko bahwa foto varian itu memang belum ada.
//
// Kenapa TIDAK meminjam foto varian lain: alasan yang sama, lebih parah.
// Memakai foto Sukari 3 kg untuk Sukari 1 kg berarti menunjukkan kemasan yang
// salah.

export interface FotoKandidat {
  id: number;
  /** Varian pemilik foto; null = foto milik produk (tidak dipakai card). */
  variantId: number | null;
  /** Urutan tampil di galeri produk (kecil lebih dulu). */
  sortOrder: number;
}

export interface FotoTerpilih {
  id: number;
}

/**
 * Pilih foto untuk satu varian dari daftar foto seorang produk.
 *
 * `fotos` boleh berisi foto produk dan foto semua variannya; pencocokan
 * dilakukan di sini supaya pemanggil tidak perlu memfilter lebih dulu.
 */
export function pilihFotoVarian(
  variantId: number,
  fotos: readonly FotoKandidat[],
): FotoTerpilih | null {
  const milikVarian = fotos
    .filter((foto) => foto.variantId === variantId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)[0];
  return milikVarian ? { id: milikVarian.id } : null;
}
