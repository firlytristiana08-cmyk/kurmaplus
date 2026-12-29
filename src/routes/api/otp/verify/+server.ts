import { json } from "@sveltejs/kit";
import {
  checkFirstOrderEligibility,
  findActiveResellerByEmail,
  getLatestCustomerProfileByEmail,
  getSettings,
} from "#lib/server/db";
import {
  EMAIL_OTP_CHALLENGE_COOKIE,
  EMAIL_SESSION_COOKIE,
  EMAIL_SESSION_MAX_AGE_SECONDS,
  type EmailOtpChallengePayload,
  hashEmailOtp,
  normalizeEmail,
  otpSigningSecret,
  signToken,
  verifyToken,
} from "#lib/server/email-otp";
import { promoConfigFromSettings } from "#lib/server/promo";
import type { RequestHandler } from "./$types";

function clientIpFrom(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "lokal"
  );
}

export const POST: RequestHandler = async ({ request, cookies, url }) => {
  let body: { email?: unknown; otp?: unknown } | null = null;
  try {
    body = (await request.json()) as { email?: unknown; otp?: unknown };
  } catch {
    return json({ ok: false, message: "Permintaan tidak valid." }, { status: 400 });
  }
  const email = normalizeEmail(String(body?.email ?? ""));
  const otp = String(body?.otp ?? "").replace(/[^\d]/g, "");
  if (!email || otp.length < 4 || otp.length > 8) {
    return json({ ok: false, message: "Masukkan kode OTP 6 digit dengan benar." }, { status: 400 });
  }

  const secret = otpSigningSecret(process.env);
  const challenge = await verifyToken<EmailOtpChallengePayload>(
    cookies.get(EMAIL_OTP_CHALLENGE_COOKIE),
    secret,
  );
  if (!challenge || challenge.email !== email) {
    return json(
      { ok: false, message: "Sesi OTP sudah kedaluwarsa. Silakan minta kode baru." },
      { status: 400 },
    );
  }

  const actualHash = await hashEmailOtp(otp, email, secret);
  if (actualHash !== challenge.otpHash) {
    return json({ ok: false, message: "Kode OTP tidak cocok." }, { status: 400 });
  }

  cookies.delete(EMAIL_OTP_CHALLENGE_COOKIE, { path: "/" });
  const sessionToken = await signToken(
    { email, exp: Date.now() + EMAIL_SESSION_MAX_AGE_SECONDS * 1000 },
    secret,
  );
  cookies.set(EMAIL_SESSION_COOKIE, sessionToken, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    maxAge: EMAIL_SESSION_MAX_AGE_SECONDS,
  });

  const [profile, settings, reseller] = await Promise.all([
    getLatestCustomerProfileByEmail(email),
    getSettings(),
    findActiveResellerByEmail(email),
  ]);
  const promoConfig = promoConfigFromSettings(settings);
  const eligibility =
    !reseller && promoConfig.enabled
      ? await checkFirstOrderEligibility({
          email,
          deviceId: cookies.get("kurma_device") ?? null,
          clientIp: clientIpFrom(request),
        })
      : { eligible: false, reason: "disabled" as const };

  return json(
    {
      ok: true,
      email,
      profile,
      reseller: reseller ? { name: reseller.name, email: reseller.email } : null,
      promoEligible: !reseller && promoConfig.enabled && eligibility.eligible,
      promoReason: reseller ? "reseller" : (eligibility.reason ?? null),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
};
