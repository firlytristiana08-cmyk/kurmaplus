import { json } from "@sveltejs/kit";
import { EMAIL_OTP_CHALLENGE_COOKIE, EMAIL_SESSION_COOKIE } from "#lib/server/email-otp";
import type { RequestHandler } from "./$types";

export const DELETE: RequestHandler = async ({ cookies }) => {
  cookies.delete(EMAIL_SESSION_COOKIE, { path: "/" });
  cookies.delete(EMAIL_OTP_CHALLENGE_COOKIE, { path: "/" });
  return json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
};
