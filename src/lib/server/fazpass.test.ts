import { describe, expect, it } from "vitest";
import {
  hashPreviewOtp,
  loadFazpassConfig,
  requestFazpassOtp,
  signToken,
  verifyFazpassOtp,
  verifyToken,
} from "./fazpass";

describe("fazpass client & token helper", () => {
  it("mengembalikan null bila kredensial belum diisi (mode pratinjau)", () => {
    expect(loadFazpassConfig({} as NodeJS.ProcessEnv)).toBeNull();
    expect(loadFazpassConfig({ FAZPASS_MERCHANT_KEY: "m1" } as NodeJS.ProcessEnv)).toBeNull();
  });

  it("memuat konfigurasi saat merchantKey dan gatewayKey tersedia", () => {
    const cfg = loadFazpassConfig({
      FAZPASS_MERCHANT_KEY: "m-key",
      FAZPASS_GATEWAY_KEY: "g-key",
      FAZPASS_BASE_URL: "https://api.fazpass.com/",
    } as NodeJS.ProcessEnv);
    expect(cfg).toEqual({
      merchantKey: "m-key",
      gatewayKey: "g-key",
      baseUrl: "https://api.fazpass.com",
    });
  });

  it("menandatangani dan memverifikasi token serta menolak token palsu atau kedaluwarsa", async () => {
    const secret = "test-secret";
    const now = 1_700_000_000_000;
    const token = await signToken({ phone: "6281234567890", exp: now + 60_000 }, secret);
    const decoded = await verifyToken<{ phone: string; exp: number }>(token, secret, now);
    expect(decoded?.phone).toBe("6281234567890");

    expect(await verifyToken(token, "wrong-secret", now)).toBeNull();
    expect(await verifyToken(token, secret, now + 120_000)).toBeNull();
    expect(await verifyToken(`${token}x`, secret, now)).toBeNull();
  });

  it("menghasilkan hash OTP pratinjau yang konsisten per nomor dan kode", async () => {
    const h1 = await hashPreviewOtp("123456", "6281234567890", "sec");
    const h2 = await hashPreviewOtp("123456", "6281234567890", "sec");
    const h3 = await hashPreviewOtp("654321", "6281234567890", "sec");
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it("memanggil endpoint request dan verify Fazpass dengan payload yang benar", async () => {
    const calls: { url: string; body: string; auth: string | null }[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(input),
        body: String(init?.body ?? ""),
        auth: headers.get("Authorization"),
      });
      if (String(input).endsWith("/request")) {
        return new Response(JSON.stringify({ status: true, data: { id: "otp-abc" } }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ status: true }), { status: 200 });
    };

    const cfg = {
      merchantKey: "m-key",
      gatewayKey: "g-key",
      baseUrl: "https://api.fazpass.com",
    };
    const reqRes = await requestFazpassOtp(cfg, "6281234567890", mockFetch);
    expect(reqRes.otpId).toBe("otp-abc");
    const verRes = await verifyFazpassOtp(cfg, "otp-abc", "123456", mockFetch);
    expect(verRes.valid).toBe(true);

    expect(calls[0]).toEqual({
      url: "https://api.fazpass.com/v1/otp/request",
      body: JSON.stringify({ phone: "6281234567890", gateway_key: "g-key" }),
      auth: "Bearer m-key",
    });
    expect(calls[1]).toEqual({
      url: "https://api.fazpass.com/v1/otp/verify",
      body: JSON.stringify({ otp_id: "otp-abc", otp: "123456" }),
      auth: "Bearer m-key",
    });
  });
});
