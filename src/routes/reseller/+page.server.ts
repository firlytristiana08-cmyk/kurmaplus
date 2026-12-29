import {
  findActiveResellerByEmail,
  getSettings,
  resellerMinSubtotalFromSettings,
} from "#lib/server/db";
import {
  EMAIL_SESSION_COOKIE,
  type EmailSessionPayload,
  otpSigningSecret,
  verifyToken,
} from "#lib/server/email-otp";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ cookies }) => {
  const settings = await getSettings();
  const session = await verifyToken<EmailSessionPayload>(
    cookies.get(EMAIL_SESSION_COOKIE),
    otpSigningSecret(process.env),
  );
  const reseller = session?.email ? await findActiveResellerByEmail(session.email) : null;
  return {
    reseller: reseller ? { name: reseller.name, email: reseller.email } : null,
    minSubtotalIdr: resellerMinSubtotalFromSettings(settings),
    shopWhatsapp: settings.shop_whatsapp || "6281287350024",
  };
};
