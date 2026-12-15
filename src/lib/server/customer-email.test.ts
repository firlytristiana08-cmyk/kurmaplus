import { describe, expect, it, vi } from "vitest";
import {
  buildOrderPaidEmail,
  buildOwnerPaidEmail,
  sendCustomerPaidEmail,
  sendOwnerPaidEmail,
} from "./customer-email";
import type { OrderDetail } from "./db";

function sampleOrder(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    code: "NGUE9SYN",
    status: "paid",
    customerName: "Ahmad",
    customerPhone: "081234567890",
    email: "ahmad@example.com",
    address: "Jl. Kurma No. 7",
    city: "Jakarta Selatan",
    lat: -6.2,
    lng: 106.8,
    courier: "Grab Express",
    deliveryDate: "2026-12-06",
    subtotalIdr: 135000,
    discountIdr: 0,
    promoLabel: null,
    totalIdr: 135000,
    note: null,
    createdAt: "2026-12-04T04:00:00.000Z",
    expiresAt: "2026-12-04T05:00:00.000Z",
    paidAt: "2026-12-04T04:10:00.000Z",
    checkoutUrl: null,
    items: [{ name: "Kurma Ajwa 500g", priceIdr: 135000, qty: 1 }],
    ...overrides,
  };
}

describe("buildOrderPaidEmail", () => {
  it("memuat no. invoice dan tautan lacak pesanan", () => {
    const content = buildOrderPaidEmail(sampleOrder(), {
      baseUrl: "https://kurmaplus.com/",
      shopWhatsapp: "081199998888",
    });

    expect(content.subject).toContain("NGUE9SYN");
    expect(content.html).toContain("NGUE9SYN");
    expect(content.html).toContain("https://kurmaplus.com/lacak?kode=NGUE9SYN");
    expect(content.html).toContain("https://kurmaplus.com/pesanan/NGUE9SYN");
    expect(content.html).toContain("Kurma Ajwa 500g");
    expect(content.html).toContain("081199998888");

    expect(content.text).toContain("NGUE9SYN");
    expect(content.text).toContain("https://kurmaplus.com/lacak?kode=NGUE9SYN");
    expect(content.text).toContain("https://kurmaplus.com/pesanan/NGUE9SYN");

    const withPromo = buildOrderPaidEmail(
      sampleOrder({
        subtotalIdr: 135000,
        discountIdr: 15000,
        promoLabel: "Promo Pemesan Pertama (50%, maks. Rp15.000)",
        totalIdr: 120000,
      }),
      { baseUrl: "https://kurmaplus.com" },
    );
    expect(withPromo.html).toContain("Promo Pemesan Pertama");
    expect(withPromo.html).toContain("-Rp15.000");
    expect(withPromo.text).toContain("Subtotal");
    expect(withPromo.text).toContain("-Rp15.000");
  });

  it("meng-escape karakter HTML pada input pembeli", () => {
    const content = buildOrderPaidEmail(
      sampleOrder({ customerName: '<script>alert("x")</script>' }),
      { baseUrl: "https://kurmaplus.com" },
    );

    expect(content.html).not.toContain("<script>");
    expect(content.html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  });
});

describe("sendCustomerPaidEmail", () => {
  it("tidak memanggil fetch jika apiKey atau email pelanggan kosong", async () => {
    const fetchSpy = vi.fn();

    expect(
      await sendCustomerPaidEmail(sampleOrder(), {
        baseUrl: "https://kurmaplus.com",
        apiKey: "",
        fetchFn: fetchSpy as unknown as typeof fetch,
      }),
    ).toBe(false);

    expect(
      await sendCustomerPaidEmail(sampleOrder({ email: null }), {
        baseUrl: "https://kurmaplus.com",
        apiKey: "re_test_123",
        fetchFn: fetchSpy as unknown as typeof fetch,
      }),
    ).toBe(false);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("mengirim payload Resend dengan pengirim admin@kurmaplus.com", async () => {
    const fetchSpy = vi.fn<typeof fetch>(
      async () => new Response('{"id":"email_1"}', { status: 200 }),
    );

    const ok = await sendCustomerPaidEmail(sampleOrder(), {
      baseUrl: "https://kurmaplus.com",
      apiKey: "re_test_123",
      fetchFn: fetchSpy,
    });

    expect(ok).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [endpoint, init] = fetchSpy.mock.calls[0];
    expect(endpoint).toBe("https://api.resend.com/emails");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string> | undefined)?.authorization).toBe(
      "Bearer re_test_123",
    );

    const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(payload.from).toBe("KURMAPLUS <admin@kurmaplus.com>");
    expect(payload.reply_to).toBe("admin@kurmaplus.com");
    expect(payload.to).toEqual(["ahmad@example.com"]);
    expect(String(payload.subject)).toContain("NGUE9SYN");
    expect(String(payload.html)).toContain("NGUE9SYN");
    expect(String(payload.text)).toContain("NGUE9SYN");
  });

  it("mengembalikan false secara aman bila Resend error atau jaringan gagal", async () => {
    const failHttp = vi.fn(async () => new Response("bad", { status: 403 }));
    const failNet = vi.fn(async () => {
      throw new Error("network down");
    });

    expect(
      await sendCustomerPaidEmail(sampleOrder(), {
        baseUrl: "https://kurmaplus.com",
        apiKey: "re_test_123",
        fetchFn: failHttp as unknown as typeof fetch,
      }),
    ).toBe(false);

    expect(
      await sendCustomerPaidEmail(sampleOrder(), {
        baseUrl: "https://kurmaplus.com",
        apiKey: "re_test_123",
        fetchFn: failNet as unknown as typeof fetch,
      }),
    ).toBe(false);
  });
});

describe("sendOwnerPaidEmail", () => {
  it("mengirim notifikasi lunas dari admin@kurmaplus.com ke email pemilik via konfigurasi", async () => {
    const content = buildOwnerPaidEmail(sampleOrder(), { baseUrl: "https://kurmaplus.com" });
    expect(content.subject).toContain("NGUE9SYN");
    expect(content.html).toContain("https://kurmaplus.com/admin/pesanan/NGUE9SYN");
    expect(content.text).toContain("Ahmad");

    const fetchSpy = vi.fn(
      async () => new Response(JSON.stringify({ id: "em_owner" }), { status: 200 }),
    );
    const ok = await sendOwnerPaidEmail(sampleOrder(), {
      baseUrl: "https://kurmaplus.com",
      ownerEmail: "owner@example.com",
      apiKey: "re_test_123",
      fetchFn: fetchSpy as unknown as typeof fetch,
    });
    expect(ok).toBe(true);
    const [, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(payload.from).toBe("KURMAPLUS <admin@kurmaplus.com>");
    expect(payload.to).toEqual(["owner@example.com"]);
    expect(payload.reply_to).toBe("ahmad@example.com");

    expect(
      await sendOwnerPaidEmail(sampleOrder(), {
        baseUrl: "https://kurmaplus.com",
        ownerEmail: "",
        apiKey: "re_test_123",
        fetchFn: fetchSpy as unknown as typeof fetch,
      }),
    ).toBe(false);
  });
});
