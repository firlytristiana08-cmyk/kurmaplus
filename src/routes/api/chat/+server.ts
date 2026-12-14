import { json } from "@sveltejs/kit";
import { askStoreAssistant, type ChatTurn, MAX_USER_MESSAGE_CHARS } from "#lib/server/cs-ai";
import { getSettings, listProducts } from "#lib/server/db";
import { bundlingConfigFromSettings, promoConfigFromSettings } from "#lib/server/promo";
import { sudahPenuh } from "#lib/server/rate-limit";
import type { RequestHandler } from "./$types";

const CHAT_IP_LIMIT = 15;
const CHAT_IP_WINDOW_MS = 10 * 60 * 1000;
const CHAT_COOLDOWN_MS = 2000;

function clientIpFrom(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "lokal"
  );
}

export const POST: RequestHandler = async ({ request }) => {
  let body: { messages?: unknown } | null = null;
  try {
    body = (await request.json()) as { messages?: unknown };
  } catch {
    return json({ ok: false, message: "Permintaan tidak valid." }, { status: 400 });
  }

  if (!Array.isArray(body?.messages) || body.messages.length === 0) {
    return json({ ok: false, message: "Pesan tidak boleh kosong." }, { status: 400 });
  }

  const turns: ChatTurn[] = [];
  for (const item of body.messages) {
    if (
      item &&
      typeof item === "object" &&
      "role" in item &&
      "text" in item &&
      (item.role === "user" || item.role === "model") &&
      typeof item.text === "string"
    ) {
      turns.push({ role: item.role, text: item.text });
    }
  }
  const last = turns[turns.length - 1];
  if (last?.role !== "user" || last.text.trim().length === 0) {
    return json({ ok: false, message: "Tulis pertanyaan Anda terlebih dahulu." }, { status: 400 });
  }
  if (last.text.trim().length > MAX_USER_MESSAGE_CHARS) {
    return json(
      {
        ok: false,
        message: `Pertanyaan maksimal ${MAX_USER_MESSAGE_CHARS} karakter agar ringkas.`,
      },
      { status: 400 },
    );
  }

  const now = new Date();
  const ip = clientIpFrom(request);
  if (
    sudahPenuh(`cs-chat-cd:${ip}`, now, { maks: 1, jendelaMs: CHAT_COOLDOWN_MS }) ||
    sudahPenuh(`cs-chat:${ip}`, now, { maks: CHAT_IP_LIMIT, jendelaMs: CHAT_IP_WINDOW_MS })
  ) {
    return json(
      {
        ok: false,
        message:
          "Terlalu banyak pertanyaan dalam waktu singkat. Tunggu sebentar atau hubungi WhatsApp toko ya.",
      },
      { status: 429 },
    );
  }

  try {
    // Hanya memuat data publik toko (produk, stok, promo, kontak toko) — tidak pernah membaca tabel orders/admin.
    const [products, settings] = await Promise.all([listProducts(), getSettings()]);
    const result = await askStoreAssistant({
      messages: turns,
      context: {
        storeOpen: settings.store_open !== "0",
        shopWhatsapp: settings.shop_whatsapp ?? settings.whatsapp_owner ?? "",
        products,
        firstOrderPromo: promoConfigFromSettings(settings),
        bundlingPromo: bundlingConfigFromSettings(settings),
      },
    });
    return json(
      { ok: true, reply: result.reply, previewMode: result.previewMode },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const detail = err instanceof Error ? err.message : "";
    return json(
      {
        ok: false,
        message: `Asisten sedang sibuk sebentar. Coba kirim ulang atau hubungi WhatsApp toko ya.${detail ? ` [${detail}]` : ""}`,
      },
      { status: 502 },
    );
  }
};
