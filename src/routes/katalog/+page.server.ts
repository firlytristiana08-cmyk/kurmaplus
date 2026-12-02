import { error } from "@sveltejs/kit";
import { type KartuKatalog, kartuKatalog } from "#lib/server/db";

export interface KatalogData {
  kartu: KartuKatalog[];
}

export const load = async (): Promise<KatalogData> => {
  try {
    // Satu baris per varian aktif. Foto sudah dipilihkan di server (foto milik
    // varian itu, atau null bila belum ada), jadi halaman tidak perlu tahu
    // apa-apa soal aturan itu.
    return { kartu: await kartuKatalog() };
  } catch {
    error(500, "Katalog belum bisa dimuat. Coba lagi sebentar lagi.");
  }
};
