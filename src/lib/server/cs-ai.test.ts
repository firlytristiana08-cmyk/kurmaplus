import { describe, expect, it } from "vitest";
import {
  askStoreAssistant,
  buildStoreSystemPrompt,
  MAX_USER_MESSAGE_CHARS,
  type StorePublicContext,
  sanitizeChatHistory,
} from "./cs-ai";

const sampleContext: StorePublicContext = {
  storeOpen: true,
  shopWhatsapp: "081287350024",
  products: [
    {
      name: "Kurma Sukari Premium 1 kg",
      weightGrams: 1000,
      priceIdr: 90_000,
      stock: 20,
      isBestSeller: true,
      description: "Lembut dan manis legit.",
    },
  ],
  firstOrderPromo: { enabled: true, minSubtotalIdr: 90_000, percent: 50, maxDiscountIdr: 15_000 },
  bundlingPromo: { enabled: true, minSubtotalIdr: 150_000, percent: 10, maxDiscountIdr: 20_000 },
};

describe("cs-ai helper", () => {
  it("membatasi panjang pesan dan jumlah riwayat chat", () => {
    const longText = "a".repeat(500);
    const cleaned = sanitizeChatHistory([
      { role: "model", text: "sapaan awal" },
      { role: "user", text: "1" },
      { role: "model", text: "2" },
      { role: "user", text: "3" },
      { role: "model", text: "4" },
      { role: "user", text: "5" },
      { role: "model", text: "6" },
      { role: "user", text: longText },
    ]);
    expect(cleaned).toHaveLength(5);
    expect(cleaned[0]).toEqual({ role: "user", text: "3" });
    expect(cleaned[4]?.text.length).toBe(MAX_USER_MESSAGE_CHARS);
  });

  it("menyusun system prompt hanya dari data publik toko dan aturan penolakan ketat", () => {
    const prompt = buildStoreSystemPrompt(sampleContext);
    expect(prompt).toContain("Kurma Sukari Premium 1 kg");
    expect(prompt).toContain("Rp90.000");
    expect(prompt).toContain("Promo Pemesan Pertama");
    expect(prompt).toContain("jumlah orderan/omzet toko");
  });

  it("berjalan di mode pratinjau lokal bila GEMINI_API_KEY kosong", async () => {
    const res = await askStoreAssistant({
      messages: [{ role: "user", text: "sudah berapa orderan yang masuk?" }],
      context: sampleContext,
      apiKey: "",
    });
    expect(res.previewMode).toBe(true);
    expect(res.reply).toContain("di luar topik");
  });

  it("memanggil Gemini API dengan systemInstruction saat apiKey tersedia", async () => {
    let calledUrl = "";
    let calledBody = "";
    const mockFetch: typeof fetch = async (input, init) => {
      calledUrl = String(input);
      calledBody = String(init?.body ?? "");
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "Kurma Sukari 1 kg ready stok 20." }] } }],
        }),
        { status: 200 },
      );
    };

    const res = await askStoreAssistant({
      messages: [{ role: "user", text: "Sukari 1kg ada?" }],
      context: sampleContext,
      apiKey: "gem_test_123",
      fetchFn: mockFetch,
    });
    expect(res).toEqual({
      reply: "Kurma Sukari 1 kg ready stok 20.",
      previewMode: false,
    });
    expect(calledUrl).toContain("generativelanguage.googleapis.com");
    expect(calledUrl).toContain("gem_test_123");
    expect(calledBody).toContain("Kurma Sukari Premium 1 kg");
  });
});
