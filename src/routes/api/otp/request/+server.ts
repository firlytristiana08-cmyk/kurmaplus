import { json } from "@sveltejs/kit";
import {
  generatePreviewOtpCode,
  hashPreviewOtp,
  loadFazpassConfig,
  OTP_CHALLENGE_COOKIE,
  OTP_CHALLENGE_MAX_AGE_SECONDS,
  otpSigningSecret,
  requestFazpassOtp,
  signToken,
} from "#lib/server/fazpass";
import { sudahPenuh } from "#lib/server/rate-limit";
import { normalizePhone } from "#lib/server/validation";
import type { RequestHandler } from "./$types";

const OTP_PHONE_LIMIT = 5;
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
  let body: { phone?: unknown } | null = null;
  try {
    body = (await request.json()) as { phone?: unknown };
  } catch {
    return json({ ok: false, message: "Permintaan tidak valid." }, { status: 400 });
  }
  const phone = normalizePhone(String(body?.phone ?? ""));
  if (!phone) {
    return json(
      { ok: false, message: "Nomor WhatsApp tidak sah. Gunakan format 08… atau +62…" },
      { status: 400 },
    );
  }

  const now = new Date();
  const ip = clientIpFrom(request);
  if (
    sudahPenuh(`otp-cooldown:${phone}`, now, { maks: 1, jendelaMs: OTP_COOLDOWN_MS }) ||
    sudahPenuh(`otp-phone:${phone}`, now, { maks: OTP_PHONE_LIMIT, jendelaMs: OTP_WINDOW_MS }) ||
    sudahPenuh(`otp-ip:${ip}`, now, { maks: OTP_IP_LIMIT, jendelaMs: OTP_WINDOW_MS })
  ) {
    return json(
      { ok: false, message: "Tunggu sebentar sebelum meminta kode OTP lagi." },
      { status: 429 },
    );
  }

  const secret = otpSigningSecret(process.env);
  const config = loadFazpassConfig(process.env);
  const exp = now.getTime() + OTP_CHALLENGE_MAX_AGE_SECONDS * 1000;

  if (!config) {
    const previewCode = generatePreviewOtpCode();
    const previewHash = await hashPreviewOtp(previewCode, phone, secret);
    const token = await signToken({ phone, otpId: "preview", previewHash, exp }, secret);
    cookies.set(OTP_CHALLENGE_COOKIE, token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: url.protocol === "https:",
      maxAge: OTP_CHALLENGE_MAX_AGE_SECONDS,
    });
    return json(
      { ok: true, phone, previewMode: true, previewCode },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const { otpId } = await requestFazpassOtp(config, phone);
    const token = await signToken({ phone, otpId, exp }, secret);
    cookies.set(OTP_CHALLENGE_COOKIE, token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: url.protocol === "https:",
      maxAge: OTP_CHALLENGE_MAX_AGE_SECONDS,
    });
    return json(
      { ok: true, phone, previewMode: false },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Gagal menghubungi layanan OTP.";
    return json({ ok: false, message: detail }, { status: 502 });
  }
};
