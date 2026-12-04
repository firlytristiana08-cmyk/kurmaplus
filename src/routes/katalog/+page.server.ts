import { error } from "@sveltejs/kit";
import { expireStaleOrders, type KartuKatalog, kartuKatalog } from "#lib/server/db";

export interface KatalogData {
  kartu: KartuKatalog[];
}

export const load = async (): Promise<KatalogData> => {
  try {
    // Pastikan stok pesanan yang sudah melewati batas bayar kembali tersedia
    // sebelum daftar katalog disusun.
    await expireStaleOrders(new Date());
    return { kartu: await kartuKatalog() };
  } catch {
    error(500, "Katalog belum bisa dimuat. Coba lagi sebentar lagi.");
  }
};
