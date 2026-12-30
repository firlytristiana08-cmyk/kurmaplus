import { findActiveResellerByEmail, listProducts, type ProductView } from "#lib/server/db";
import {
  EMAIL_SESSION_COOKIE,
  type EmailSessionPayload,
  otpSigningSecret,
  verifyToken,
} from "#lib/server/email-otp";
import type { PageServerLoad } from "./$types";

export interface CartData {
  products: ProductView[];
  reseller: { name: string; email: string } | null;
}

export const load: PageServerLoad = async ({ cookies }): Promise<CartData> => {
  const emailSession = await verifyToken<EmailSessionPayload>(
    cookies.get(EMAIL_SESSION_COOKIE),
    otpSigningSecret(process.env),
  );
  const [products, activeReseller] = await Promise.all([
    listProducts(),
    emailSession?.email ? findActiveResellerByEmail(emailSession.email) : Promise.resolve(null),
  ]);
  return {
    products,
    reseller: activeReseller ? { name: activeReseller.name, email: activeReseller.email } : null,
  };
};
