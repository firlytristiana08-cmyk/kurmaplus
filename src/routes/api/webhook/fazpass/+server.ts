import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store",
};

export const OPTIONS: RequestHandler = async () => {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
};

export const GET: RequestHandler = async () => {
  return json({ ok: true, service: "kurmaplus-fazpass-callback" }, { headers: CORS_HEADERS });
};

export const POST: RequestHandler = async ({ request }) => {
  // Terima payload status pengiriman OTP dari Fazpass (atau tombol Test Callback).
  await request.text().catch(() => "");
  return json({ ok: true }, { status: 200, headers: CORS_HEADERS });
};
