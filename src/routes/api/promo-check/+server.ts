import { json } from "@sveltejs/kit";
import { checkFirstOrderEligibility, getSettings } from "#lib/server/db";
import { promoConfigFromSettings } from "#lib/server/promo";
import { normalizePhone } from "#lib/server/validation";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ url, cookies, request }) => {
  const settings = await getSettings();
  const config = promoConfigFromSettings(settings);
  if (!config.enabled) {
    return json({ eligible: false, reason: "disabled" });
  }
  const rawPhone = url.searchParams.get("phone") ?? "";
  const phone = rawPhone.trim() ? normalizePhone(rawPhone) : null;
  const deviceId = cookies.get("kurma_device") ?? null;
  const clientIp =
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "lokal";

  const result = await checkFirstOrderEligibility({ phone, deviceId, clientIp });
  return json(result, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
};
