// Pembatasan laju sederhana per IP (FR-10).
//
// Batasannya disimpan di memori proses. Di Cloudflare Workers setiap isolate
// punya salinannya sendiri, jadi ini BUKAN pembatas global — nilainya sebagai
// pengaman adalah "membuat penyalahgunaan berulang jadi mahal", bukan
// "menjamin hanya N permintaan per jam di seluruh dunia".
//
// Itu sudah cukup untuk tujuannya: mencegah satu skrip membanjiri API DOKU
// (yang punya kuota) atau membuat puluhan pesanan palsu berturut-turut dari
// satu alamat. Untuk pembatas yang benar-benar global, Cloudflare menyediakan
// Rate Limiting Rules di tingkat platform — itu pekerjaan konfigurasi, bukan
// kode.
//
// Catatan kejujuran: modul ini sengaja TIDAK dipakai untuk melindungi halaman
// /pesanan dari penebakan kode. Kode pesanan 8 karakter dari 32 huruf
// (≈1,1 triliun kombinasi) sudah jauh di luar jangkauan penebakan, dan
// pembatas per-isolate tidak akan menambah keamanan nyata di sana.

/** Jendela waktu dan jumlah maksimum, dapat diatur per pemakaian. */
export interface BatasLaju {
  /** Jumlah maksimum kejadian dalam satu jendela. */
  maks: number;
  /** Panjang jendela dalam milidetik. */
  jendelaMs: number;
}

const catatan = new Map<string, number[]>();

/**
 * Catat satu kejadian untuk `kunci`. Mengembalikan true bila batas terlampaui
 * (pemanggil sebaiknya menolak permintaan).
 *
 * Kejadian yang terlampaui TETAP dicatat, supaya penyerang tidak bisa
 * "menunggu satu slot kosong" lalu langsung lolos lagi.
 */
export function terlampaui(kunci: string, now: Date, batas: BatasLaju): boolean {
  const jejak = (catatan.get(kunci) ?? []).filter((at) => now.getTime() - at < batas.jendelaMs);
  jejak.push(now.getTime());
  catatan.set(kunci, jejak);
  return jejak.length > batas.maks;
}

/**
 * Apakah `kunci` sudah mencapai batas, TANPA mencatat kejadian baru.
 * Dipakai untuk pemeriksaan lebih awal (mis. sebelum membaca body permintaan).
 */
export function sudahPenuh(kunci: string, now: Date, batas: BatasLaju): boolean {
  const jejak = (catatan.get(kunci) ?? []).filter((at) => now.getTime() - at < batas.jendelaMs);
  catatan.set(kunci, jejak);
  return jejak.length >= batas.maks;
}

/** Kosongkan catatan — hanya untuk pengujian. */
export function kosongkanCatatanLaju(): void {
  catatan.clear();
}
