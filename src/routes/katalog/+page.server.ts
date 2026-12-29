import { error } from "@sveltejs/kit";
import {
  expireStaleOrders,
  findActiveResellerByEmail,
  getSettings,
  type KartuKatalog,
  kartuKatalog,
  resellerMinSubtotalFromSettings,
} from "#lib/server/db";
import {
  EMAIL_SESSION_COOKIE,
  type EmailSessionPayload,
  otpSigningSecret,
  verifyToken,
} from "#lib/server/email-otp";
import {
  type BundlingPromoConfig,
  bundlingConfigFromSettings,
  type FirstOrderPromoConfig,
  promoConfigFromSettings,
} from "#lib/server/promo";
import type { PageServerLoad } from "./$types";

export interface KatalogData {
  kartu: KartuKatalog[];
  promo?: FirstOrderPromoConfig;
  bundlingPromo?: BundlingPromoConfig;
  reseller?: { name: string; email: string } | null;
  resellerMinSubtotalIdr?: number;
}

export const load: PageServerLoad = async ({ cookies }): Promise<KatalogData> => {
  try {
    // Pastikan stok pesanan yang sudah melewati batas bayar kembali tersedia
    // sebelum daftar katalog disusun.
    await expireStaleOrders(new Date());
    const emailSession = await verifyToken<EmailSessionPayload>(
      cookies.get(EMAIL_SESSION_COOKIE),
      otpSigningSecret(process.env),
    );
    const [kartu, settings, activeReseller] = await Promise.all([
      kartuKatalog(),
      getSettings(),
      emailSession?.email ? findActiveResellerByEmail(emailSession.email) : Promise.resolve(null),
    ]);
    return {
      kartu,
      promo: promoConfigFromSettings(settings),
      bundlingPromo: bundlingConfigFromSettings(settings),
      reseller: activeReseller ? { name: activeReseller.name, email: activeReseller.email } : null,
      resellerMinSubtotalIdr: resellerMinSubtotalFromSettings(settings),
    };
  } catch {
    error(500, "Katalog belum bisa dimuat. Coba lagi sebentar lagi.");
  }
};
