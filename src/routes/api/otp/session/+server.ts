import { json } from "@sveltejs/kit";
import { OTP_CHALLENGE_COOKIE, WA_SESSION_COOKIE } from "#lib/server/fazpass";
import type { RequestHandler } from "./$types";

export const DELETE: RequestHandler = async ({ cookies }) => {
  cookies.delete(WA_SESSION_COOKIE, { path: "/" });
  cookies.delete(OTP_CHALLENGE_COOKIE, { path: "/" });
  return json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
};
