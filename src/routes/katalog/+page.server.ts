import { error } from "@sveltejs/kit";
import { expireStaleOrders, getSettings, type KartuKatalog, kartuKatalog } from "#lib/server/db";
import {
  type BundlingPromoConfig,
  bundlingConfigFromSettings,
  type FirstOrderPromoConfig,
  promoConfigFromSettings,
} from "#lib/server/promo";

export interface KatalogData {
  kartu: KartuKatalog[];
  promo?: FirstOrderPromoConfig;
  bundlingPromo?: BundlingPromoConfig;
}

export const load = async (): Promise<KatalogData> => {
  try {
    // Pastikan stok pesanan yang sudah melewati batas bayar kembali tersedia
    // sebelum daftar katalog disusun.
    await expireStaleOrders(new Date());
    const [kartu, settings] = await Promise.all([kartuKatalog(), getSettings()]);
    return {
      kartu,
      promo: promoConfigFromSettings(settings),
      bundlingPromo: bundlingConfigFromSettings(settings),
    };
  } catch {
    error(500, "Katalog belum bisa dimuat. Coba lagi sebentar lagi.");
  }
};
