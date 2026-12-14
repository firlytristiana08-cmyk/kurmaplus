import { json } from "@sveltejs/kit";
import {
  checkFirstOrderEligibility,
  getLatestCustomerProfileByPhone,
  getSettings,
} from "#lib/server/db";
import {
  hashPreviewOtp,
  loadFazpassConfig,
  OTP_CHALLENGE_COOKIE,
  type OtpChallengePayload,
  otpSigningSecret,
  signToken,
  verifyFazpassOtp,
  verifyToken,
  WA_SESSION_COOKIE,
  WA_SESSION_MAX_AGE_SECONDS,
} from "#lib/server/fazpass";
import { promoConfigFromSettings } from "#lib/server/promo";
import { normalizePhone } from "#lib/server/validation";
import type { RequestHandler } from "./$types";

function clientIpFrom(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "lokal"
  );
}

export const POST: RequestHandler = async ({ request, cookies, url }) => {
  let body: { phone?: unknown; otp?: unknown } | null = null;
  try {
    body = (await request.json()) as { phone?: unknown; otp?: unknown };
  } catch {
    return json({ ok: false, message: "Permintaan tidak valid." }, { status: 400 });
  }
  const phone = normalizePhone(String(body?.phone ?? ""));
  const otp = String(body?.otp ?? "").replace(/[^\d]/g, "");
  if (!phone || otp.length < 4 || otp.length > 8) {
    return json(
      { ok: false, message: "Masukkan kode OTP 4–8 digit dengan benar." },
      { status: 400 },
    );
  }

  const secret = otpSigningSecret(process.env);
  const challenge = await verifyToken<OtpChallengePayload>(
    cookies.get(OTP_CHALLENGE_COOKIE),
    secret,
  );
  if (!challenge || challenge.phone !== phone) {
    return json(
      { ok: false, message: "Sesi OTP sudah kedaluwarsa. Silakan minta kode baru." },
      { status: 400 },
    );
  }

  const config = loadFazpassConfig(process.env);
  if (!config || challenge.otpId === "preview") {
    const expectedHash = challenge.previewHash ?? "";
    const actualHash = await hashPreviewOtp(otp, phone, secret);
    if (!expectedHash || actualHash !== expectedHash) {
      return json({ ok: false, message: "Kode OTP tidak cocok." }, { status: 400 });
    }
  } else {
    const result = await verifyFazpassOtp(config, challenge.otpId, otp);
    if (!result.valid) {
      return json(
        { ok: false, message: result.message ?? "Kode OTP tidak cocok." },
        { status: 400 },
      );
    }
  }

  cookies.delete(OTP_CHALLENGE_COOKIE, { path: "/" });
  const sessionToken = await signToken(
    { phone, exp: Date.now() + WA_SESSION_MAX_AGE_SECONDS * 1000 },
    secret,
  );
  cookies.set(WA_SESSION_COOKIE, sessionToken, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    maxAge: WA_SESSION_MAX_AGE_SECONDS,
  });

  const [profile, settings] = await Promise.all([
    getLatestCustomerProfileByPhone(phone),
    getSettings(),
  ]);
  const promoConfig = promoConfigFromSettings(settings);
  const eligibility = promoConfig.enabled
    ? await checkFirstOrderEligibility({
        phone,
        deviceId: cookies.get("kurma_device") ?? null,
        clientIp: clientIpFrom(request),
      })
    : { eligible: false, reason: "disabled" as const };

  return json(
    {
      ok: true,
      phone,
      profile,
      promoEligible: promoConfig.enabled && eligibility.eligible,
      promoReason: eligibility.reason ?? null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
};
