import { json } from "@sveltejs/kit";
import { checkFirstOrderEligibility, getSettings } from "#lib/server/db";
import { normalizeEmail } from "#lib/server/email-otp";
import { promoConfigFromSettings } from "#lib/server/promo";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ url, cookies, request }) => {
  const settings = await getSettings();
  const config = promoConfigFromSettings(settings);
  if (!config.enabled) {
    return json({ eligible: false, reason: "disabled" });
  }
  const rawEmail = url.searchParams.get("email") ?? "";
  const email = rawEmail.trim() ? normalizeEmail(rawEmail) : null;
  const deviceId = cookies.get("kurma_device") ?? null;
  const clientIp =
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "lokal";

  const result = await checkFirstOrderEligibility({ email, deviceId, clientIp });
  return json(result, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
};
