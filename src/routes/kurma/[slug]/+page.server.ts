import { error } from "@sveltejs/kit";
import {
  expireStaleOrders,
  findActiveResellerByEmail,
  getProductBySlug,
  type ProductView,
} from "#lib/server/db";
import {
  EMAIL_SESSION_COOKIE,
  type EmailSessionPayload,
  otpSigningSecret,
  verifyToken,
} from "#lib/server/email-otp";
import type { PageServerLoad } from "./$types";

export interface ProductData {
  product: ProductView;
  photos: { id: number; src: string; versi: number }[];
  reseller?: { name: string; email: string } | null;
}

export const load: PageServerLoad = async ({ params, cookies }): Promise<ProductData> => {
  await expireStaleOrders(new Date());
  const emailSession = await verifyToken<EmailSessionPayload>(
    cookies.get(EMAIL_SESSION_COOKIE),
    otpSigningSecret(process.env),
  );
  const [product, activeReseller] = await Promise.all([
    getProductBySlug(params.slug),
    emailSession?.email ? findActiveResellerByEmail(emailSession.email) : Promise.resolve(null),
  ]);
  if (!product) {
    error(404, "Produk tidak ditemukan.");
  }
  // Galeri foto: baris product_photos — semuanya diatur di admin.
  const photos = product.photos;
  return {
    product,
    photos,
    reseller: activeReseller ? { name: activeReseller.name, email: activeReseller.email } : null,
  };
};
