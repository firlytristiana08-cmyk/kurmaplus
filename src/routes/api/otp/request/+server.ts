import { json } from "@sveltejs/kit";
import { findActiveResellerByEmail } from "#lib/server/db";
import {
  EMAIL_OTP_CHALLENGE_COOKIE,
  EMAIL_OTP_CHALLENGE_MAX_AGE_SECONDS,
  generateOtpCode,
  hashEmailOtp,
  normalizeEmail,
  otpSigningSecret,
  resendApiKey,
  sendEmailOtp,
  signToken,
} from "#lib/server/email-otp";
import { sudahPenuh } from "#lib/server/rate-limit";
import type { RequestHandler } from "./$types";

const OTP_EMAIL_LIMIT = 5;
const OTP_IP_LIMIT = 10;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_WINDOW_MS = 15 * 60 * 1000;

function clientIpFrom(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "lokal"
  );
}

export const POST: RequestHandler = async ({ request, cookies, url }) => {
  let body: { email?: unknown; resellerOnly?: unknown } | null = null;
  try {
    body = (await request.json()) as { email?: unknown; resellerOnly?: unknown };
  } catch {
    return json({ ok: false, message: "Permintaan tidak valid." }, { status: 400 });
  }
  const email = normalizeEmail(String(body?.email ?? ""));
  if (!email) {
    return json({ ok: false, message: "Format email belum benar." }, { status: 400 });
  }
  if (body?.resellerOnly === true) {
    const reseller = await findActiveResellerByEmail(email);
    if (!reseller) {
      return json(
        {
          ok: false,
          message:
            "Email ini belum terdaftar sebagai mitra reseller aktif KURMAPLUS. Hubungi WhatsApp toko untuk pendaftaran.",
        },
        { status: 403 },
      );
    }
  }

  const now = new Date();
  const ip = clientIpFrom(request);
  if (
    sudahPenuh(`otp-cooldown:${email}`, now, { maks: 1, jendelaMs: OTP_COOLDOWN_MS }) ||
    sudahPenuh(`otp-email:${email}`, now, { maks: OTP_EMAIL_LIMIT, jendelaMs: OTP_WINDOW_MS }) ||
    sudahPenuh(`otp-ip:${ip}`, now, { maks: OTP_IP_LIMIT, jendelaMs: OTP_WINDOW_MS })
  ) {
    return json(
      { ok: false, message: "Tunggu sebentar sebelum meminta kode OTP lagi." },
      { status: 429 },
    );
  }

  const secret = otpSigningSecret(process.env);
  const otp = generateOtpCode();
  const otpHash = await hashEmailOtp(otp, email, secret);
  const exp = now.getTime() + EMAIL_OTP_CHALLENGE_MAX_AGE_SECONDS * 1000;
  const token = await signToken({ email, otpHash, exp }, secret);

  const apiKey = resendApiKey(process.env);
  if (!apiKey) {
    cookies.set(EMAIL_OTP_CHALLENGE_COOKIE, token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: url.protocol === "https:",
      maxAge: EMAIL_OTP_CHALLENGE_MAX_AGE_SECONDS,
    });
    return json(
      { ok: true, email, previewMode: true, previewCode: otp },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const sent = await sendEmailOtp(email, otp, { apiKey });
  if (!sent.sent) {
    return json(
      { ok: false, message: sent.error || "Gagal mengirim email OTP. Coba lagi." },
      { status: 502 },
    );
  }

  cookies.set(EMAIL_OTP_CHALLENGE_COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    maxAge: EMAIL_OTP_CHALLENGE_MAX_AGE_SECONDS,
  });
  return json(
    { ok: true, email, previewMode: false },
    { headers: { "Cache-Control": "no-store" } },
  );
};
