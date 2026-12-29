import { type Actions, fail, redirect } from "@sveltejs/kit";
import * as v from "valibot";
import { publicBaseUrl } from "#lib/server/base-url";
import {
  bookedCounts,
  checkFirstOrderEligibility,
  createOrder,
  effectiveUnitPrice,
  expireStaleOrders,
  findActiveResellerByEmail,
  getLatestCustomerProfileByEmail,
  getSettings,
  listProducts,
  newCode,
  type ProductView,
  resellerMinSubtotalFromSettings,
  saveCheckoutUrl,
  type VerifiedCustomerProfile,
} from "#lib/server/db";
import { createCheckoutPayment, loadDokuConfig } from "#lib/server/doku";
import {
  EMAIL_SESSION_COOKIE,
  type EmailSessionPayload,
  normalizeEmail,
  otpSigningSecret,
  resendApiKey,
  verifyToken,
} from "#lib/server/email-otp";
import {
  boundsFromSettings,
  isInServiceArea,
  isServiceCity,
  JABODETABEK_CITIES,
} from "#lib/server/geo";
import {
  bundlingConfigFromSettings,
  dokuLineItemsWithDiscount,
  promoConfigFromSettings,
} from "#lib/server/promo";
import { sudahPenuh } from "#lib/server/rate-limit";
import {
  type DeliveryOption,
  deliveryDatesForCourier,
  isDeliverableDate,
} from "#lib/server/schedule";
import { checkoutSchema, normalizePhone } from "#lib/server/validation";

export interface CheckoutPromoView {
  enabled: boolean;
  minSubtotalIdr: number;
  percent: number;
  maxDiscountIdr: number;
  eligible: boolean;
  reason: "disabled" | "email" | "phone" | "device" | "ip" | null;
}

export interface BundlingPromoView {
  enabled: boolean;
  minSubtotalIdr: number;
  percent: number;
  maxDiscountIdr: number;
}

export interface CheckoutData {
  products: ProductView[];
  weekendDates: DeliveryOption[];
  codDates: DeliveryOption[];
  closedDates: string[];
  cities: readonly string[];
  previewPayment: boolean;
  storeOpen: boolean;
  directMode: boolean;
  promo: CheckoutPromoView;
  bundlingPromo: BundlingPromoView;
  verifiedEmail: string | null;
  verifiedProfile: VerifiedCustomerProfile | null;
  otpPreviewMode: boolean;
  reseller: { name: string; email: string } | null;
  resellerMinSubtotalIdr: number;
}

function clientIpFrom(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "lokal"
  );
}

function closedDatesOf(settings: Record<string, string>): string[] {
  try {
    const parsed = JSON.parse(settings.closed_dates ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((d): d is string => typeof d === "string") : [];
  } catch {
    return [];
  }
}

export const load = async ({ url, cookies, request }): Promise<CheckoutData> => {
  const settings = await getSettings();
  const closedDates = closedDatesOf(settings);
  const now = new Date();
  let deviceId = cookies.get("kurma_device");
  if (!deviceId || deviceId.length < 16) {
    deviceId = crypto.randomUUID();
    cookies.set("kurma_device", deviceId, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: url.protocol === "https:",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  const emailSession = await verifyToken<EmailSessionPayload>(
    cookies.get(EMAIL_SESSION_COOKIE),
    otpSigningSecret(process.env),
  );
  const verifiedEmail = emailSession?.email ?? null;
  const [verifiedProfile, activeReseller] = await Promise.all([
    verifiedEmail ? getLatestCustomerProfileByEmail(verifiedEmail) : Promise.resolve(null),
    verifiedEmail ? findActiveResellerByEmail(verifiedEmail) : Promise.resolve(null),
  ]);
  const promoConfig = promoConfigFromSettings(settings);
  const bundlingPromo = bundlingConfigFromSettings(settings);
  const eligibility =
    !activeReseller && promoConfig.enabled
      ? await checkFirstOrderEligibility({
          email: verifiedEmail,
          deviceId,
          clientIp: clientIpFrom(request),
          now,
        })
      : { eligible: false, reason: "disabled" as const };

  const scheduleSettings = {
    cutoffWeekday: Number(settings.order_cutoff_weekday),
    cutoffTime: settings.order_cutoff_time ?? "23:59",
    dailyCapacity: Number(settings.daily_capacity),
    booked: await bookedCounts(),
  };
  // BA-10: tanggal libur menghilangkan tanggal itu dari pilihan pembeli.
  const weekendDates = deliveryDatesForCourier(now, "Grab", scheduleSettings, closedDates);
  const codDates = deliveryDatesForCourier(now, "COD", scheduleSettings, closedDates);
  return {
    products: await listProducts(),
    weekendDates,
    codDates,
    closedDates,
    cities: JABODETABEK_CITIES,
    previewPayment: loadDokuConfig(process.env) === null,
    storeOpen: settings.store_open !== "0",
    directMode: url.searchParams.has("beli"),
    promo: {
      enabled: promoConfig.enabled,
      minSubtotalIdr: promoConfig.minSubtotalIdr,
      percent: promoConfig.percent,
      maxDiscountIdr: promoConfig.maxDiscountIdr,
      eligible: promoConfig.enabled && eligibility.eligible,
      reason: eligibility.reason ?? null,
    },
    bundlingPromo,
    verifiedEmail,
    verifiedProfile,
    otpPreviewMode: resendApiKey(process.env) === "",
    reseller: activeReseller ? { name: activeReseller.name, email: activeReseller.email } : null,
    resellerMinSubtotalIdr: resellerMinSubtotalFromSettings(settings),
  };
};

// Pembatasan per IP (FR-10). Logikanya dipindah ke #lib/server/rate-limit
// agar halaman pesanan memakai batas yang sama; perilaku di sini tidak berubah.
const ORDER_LIMIT = 5;
const ORDER_WINDOW_MS = 60 * 60 * 1000;

function isRateLimited(ip: string, now: Date): boolean {
  return sudahPenuh(`pesanan:${ip}`, now, { maks: ORDER_LIMIT, jendelaMs: ORDER_WINDOW_MS });
}

export const actions: Actions = {
  default: async ({ request, url, cookies }) => {
    const now = new Date();
    await expireStaleOrders(now);

    const form = await request.formData();
    const ip = clientIpFrom(request);
    if (isRateLimited(ip, now)) {
      return fail(429, {
        message: "Terlalu banyak pesanan dari jaringan ini. Coba satu jam lagi.",
      });
    }

    let items: unknown;
    try {
      items = JSON.parse(String(form.get("items") ?? "[]"));
    } catch {
      return fail(400, { message: "Keranjang tidak sah. Muat ulang halaman ini." });
    }

    const parsed = v.safeParse(checkoutSchema, {
      customerName: form.get("customerName"),
      customerPhone: form.get("customerPhone") ?? "",
      email: form.get("email"),
      address: form.get("address"),
      city: form.get("city"),
      note: form.get("note") ?? "",
      courier: form.get("courier"),
      deliveryDate: form.get("deliveryDate"),
      lat: Number(form.get("lat")),
      lng: Number(form.get("lng")),
      items,
    });
    if (!parsed.success) {
      const firstIssue = parsed.issues[0];
      return fail(400, {
        message: firstIssue ? String(firstIssue.message) : "Data checkout belum lengkap.",
      });
    }

    const email = normalizeEmail(parsed.output.email);
    if (!email) {
      return fail(400, {
        message: "Format email belum benar.",
      });
    }
    const phone = parsed.output.customerPhone
      ? (normalizePhone(parsed.output.customerPhone) ?? "")
      : "";
    const resolvedCity =
      parsed.output.city && isServiceCity(parsed.output.city) ? parsed.output.city : "Jabodetabek";

    const settings = await getSettings();
    // BA-10: toko tutup menonaktifkan checkout dengan pesan; pesanan lama tetap.
    if (settings.store_open === "0") {
      return fail(403, {
        message: "Maaf, toko sedang tutup sementara sehingga pesanan baru belum bisa dibuat.",
      });
    }
    if (closedDatesOf(settings).includes(parsed.output.deliveryDate)) {
      return fail(400, { message: "Tanggal kirim tersebut sedang libur. Pilih tanggal lain." });
    }
    const bounds = boundsFromSettings(settings);
    if (!isInServiceArea(parsed.output.lat, parsed.output.lng, bounds)) {
      return fail(400, {
        message: "Titik peta di luar area layanan Jabodetabek. Geser pin ke lokasi tujuan.",
      });
    }

    const deliveryDates = deliveryDatesForCourier(now, parsed.output.courier, {
      cutoffWeekday: Number(settings.order_cutoff_weekday),
      cutoffTime: settings.order_cutoff_time ?? "23:59",
      dailyCapacity: Number(settings.daily_capacity),
      booked: await bookedCounts(),
    });
    if (!isDeliverableDate(parsed.output.deliveryDate, deliveryDates)) {
      return fail(400, {
        message:
          parsed.output.courier === "COD"
            ? "Tanggal kirim COD tidak tersedia atau penuh. Pilih tanggal lain mulai besok."
            : "Tanggal kirim tidak tersedia. Pilih Sabtu atau Minggu yang masih kosong.",
      });
    }

    // Server adalah sumber kebenaran harga dan stok (FR-03, FR-09).
    const products = new Map((await listProducts()).map((product) => [product.id, product]));
    for (const item of parsed.output.items) {
      const product = products.get(item.productId);
      if (!product) {
        return fail(400, { message: "Ada barang yang sudah tidak dijual. Periksa keranjang." });
      }
      if (product.stock < item.qty) {
        return fail(400, {
          message: `Stok ${product.name} tinggal ${product.stock}. Kurangi jumlahnya.`,
        });
      }
    }

    const code = newCode();
    const paymentTimeoutMinutes = Number(settings.payment_timeout_minutes);
    const deviceId = cookies.get("kurma_device") ?? null;
    const applyVoucher = String(form.get("applyVoucher") ?? "").trim();
    const emailSession = await verifyToken<EmailSessionPayload>(
      cookies.get(EMAIL_SESSION_COOKIE),
      otpSigningSecret(process.env),
    );
    const activeReseller =
      emailSession && emailSession.email === email
        ? await findActiveResellerByEmail(email)
        : null;
    const isReseller = Boolean(activeReseller);
    if (isReseller) {
      const minSubtotal = resellerMinSubtotalFromSettings(settings);
      const resellerSubtotal = parsed.output.items.reduce((sum, item) => {
        const product = products.get(item.productId);
        const unit = product
          ? effectiveUnitPrice(product.priceIdr, product.resellerPriceIdr, true)
          : 0;
        return sum + unit * item.qty;
      }, 0);
      if (minSubtotal > 0 && resellerSubtotal < minSubtotal) {
        return fail(400, {
          message: `Minimal belanja reseller Rp${minSubtotal.toLocaleString("id-ID")}. Tambahkan item ke keranjang terlebih dahulu.`,
        });
      }
    } else if (applyVoucher === "first_order") {
      if (!emailSession || emailSession.email !== email) {
        return fail(400, {
          message:
            "Verifikasi email dengan kode OTP terlebih dahulu untuk memakai Promo Pemesan Pertama.",
        });
      }
    }
    const basePromoConfig = promoConfigFromSettings(settings);
    const baseBundlingConfig = bundlingConfigFromSettings(settings);
    const promoConfig =
      !isReseller && applyVoucher === "first_order"
        ? basePromoConfig
        : { ...basePromoConfig, enabled: false };
    const bundlingConfig =
      !isReseller && applyVoucher === "bundling"
        ? baseBundlingConfig
        : { ...baseBundlingConfig, enabled: false };
    const created = await createOrder({
      code,
      customerName: parsed.output.customerName,
      customerPhone: phone,
      email,
      address: parsed.output.address,
      city: resolvedCity,
      lat: parsed.output.lat,
      lng: parsed.output.lng,
      courier: parsed.output.courier,
      deliveryDate: parsed.output.deliveryDate,
      note: parsed.output.note || null,
      items: parsed.output.items,
      now,
      paymentTimeoutMinutes,
      deviceId,
      clientIp: ip,
      promoConfig,
      bundlingConfig,
      isReseller,
    });
    if (!created.ok) {
      return fail(400, {
        message: "Stok berubah saat checkout. Periksa kembali keranjang Anda.",
      });
    }

    const dokuConfig = loadDokuConfig(process.env);
    if (dokuConfig) {
      const rawLineItems = parsed.output.items.map((item) => {
        const product = products.get(item.productId);
        return {
          name: product?.name ?? "Barang",
          quantity: item.qty,
          price: product
            ? effectiveUnitPrice(product.priceIdr, product.resellerPriceIdr, isReseller)
            : 0,
        };
      });
      const lineItems = dokuLineItemsWithDiscount(
        rawLineItems,
        created.discountIdr,
        created.totalIdr,
        created.promoLabel?.startsWith("Promo Bundling")
          ? "Promo Bundling"
          : "Promo Pemesan Pertama",
      );
      let paymentUrl: string;
      try {
        const payment = await createCheckoutPayment(
          dokuConfig,
          {
            invoiceNumber: code,
            amountIdr: created.totalIdr,
            paymentDueMinutes: paymentTimeoutMinutes,
            customer: {
              name: parsed.output.customerName,
              phone,
              email,
              address: parsed.output.address,
              city: resolvedCity,
            },
            callbackUrl: `${publicBaseUrl(url.origin)}/pesanan/${code}?dari=pembayaran`,
            notificationUrl: `${publicBaseUrl(url.origin)}/api/webhook/doku`,
            lineItems,
          },
          now,
        );
        await saveCheckoutUrl(code, payment.paymentUrl);
        paymentUrl = payment.paymentUrl;
      } catch (err) {
        const detail = err instanceof Error ? err.message : "";
        return fail(502, {
          message: `Halaman bayar DOKU belum bisa dibuka${detail === "" ? "" : ` (${detail})`}. Pesanan Anda tersimpan, coba bayar dari halaman pesanan.`,
          code,
        });
      }
      // Penting: redirect() di SvelteKit MELEMPAR exception kontrol alur —
      // wajib di luar try/catch supaya tidak ikut tertangkap dan diubah jadi fail().
      redirect(303, paymentUrl, { external: true });
    }

    // Tanpa kunci DOKU (pratinjau): pembayaran disimulasikan dari halaman pesanan.
    redirect(303, `/pesanan/${code}`);
  },
};
