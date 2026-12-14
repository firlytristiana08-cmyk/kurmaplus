import { describe, expect, it } from "vitest";
import {
  buildOtpEmail,
  hashEmailOtp,
  normalizeEmail,
  sendEmailOtp,
  signToken,
  verifyToken,
} from "./email-otp";

describe("email OTP helper (Resend)", () => {
  it("menormalisasi email dengan benar dan menolak format tidak sah", () => {
    expect(normalizeEmail("  Pembeli@Example.COM ")).toBe("pembeli@example.com");
    expect(normalizeEmail("bukan-email")).toBeNull();
    expect(normalizeEmail("")).toBeNull();
  });

  it("menandatangani dan memverifikasi token serta menolak token palsu/kedaluwarsa", async () => {
    const secret = "test-secret";
    const now = 1_700_000_000_000;
    const token = await signToken({ email: "pembeli@example.com", exp: now + 60_000 }, secret);
    const decoded = await verifyToken<{ email: string; exp: number }>(token, secret, now);
    expect(decoded?.email).toBe("pembeli@example.com");

    expect(await verifyToken(token, "wrong-secret", now)).toBeNull();
    expect(await verifyToken(token, secret, now + 120_000)).toBeNull();
  });

  it("menghasilkan hash OTP yang konsisten tanpa sensitif huruf besar/kecil pada email", async () => {
    const h1 = await hashEmailOtp("123456", "Test@Example.com", "sec");
    const h2 = await hashEmailOtp("123456", "test@example.com", "sec");
    const h3 = await hashEmailOtp("654321", "test@example.com", "sec");
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it("menyusun email OTP bermerek KURMAPLUS dan mengirim lewat Resend", async () => {
    const mail = buildOtpEmail("482910");
    expect(mail.subject).toContain("KURMAPLUS");
    expect(mail.html).toContain("482910");
    expect(mail.text).toContain("482910");

    let calledUrl = "";
    let calledAuth = "";
    let calledBody = "";
    const mockFetch: typeof fetch = async (input, init) => {
      calledUrl = String(input);
      calledAuth = new Headers(init?.headers).get("Authorization") ?? "";
      calledBody = String(init?.body ?? "");
      return new Response(JSON.stringify({ id: "em_123" }), { status: 200 });
    };

    const res = await sendEmailOtp("pembeli@example.com", "482910", {
      apiKey: "re_test_key",
      fetchFn: mockFetch,
    });
    expect(res).toEqual({ sent: true });
    expect(calledUrl).toBe("https://api.resend.com/emails");
    expect(calledAuth).toBe("Bearer re_test_key");
    expect(calledBody).toContain("KURMAPLUS <admin@kurmaplus.com>");
    expect(calledBody).toContain("pembeli@example.com");
  });
});
