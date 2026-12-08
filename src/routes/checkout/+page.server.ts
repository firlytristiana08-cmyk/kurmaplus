import { type Actions, fail, redirect } from "@sveltejs/kit";
import * as v from "valibot";
import { publicBaseUrl } from "#lib/server/base-url";
import {
  bookedCounts,
  createOrder,
  expireStaleOrders,
  getSettings,
  listProducts,
  newCode,
  type ProductView,
  saveCheckoutUrl,
} from "#lib/server/db";
import { createCheckoutPayment, loadDokuConfig } from "#lib/server/doku";
import {
  boundsFromSettings,
  isInServiceArea,
  isServiceCity,
  JABODETABEK_CITIES,
} from "#lib/server/geo";
import { sudahPenuh } from "#lib/server/rate-limit";
import {
  type DeliveryOption,
  deliveryDatesForCourier,
  isDeliverableDate,
} from "#lib/server/schedule";
import { checkoutSchema, normalizePhone } from "#lib/server/validation";

export interface CheckoutData {
  products: ProductView[];
  weekendDates: DeliveryOption[];
  codDates: DeliveryOption[];
  closedDates: string[];
  cities: readonly string[];
  previewPayment: boolean;
  storeOpen: boolean;
  directMode: boolean;
}

function closedDatesOf(settings: Record<string, string>): string[] {
  try {
    const parsed = JSON.parse(settings.closed_dates ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((d): d is string => typeof d === "string") : [];
  } catch {
    return [];
  }
}

export const load = async ({ url }): Promise<CheckoutData> => {
  const settings = await getSettings();
  const closedDates = closedDatesOf(settings);
  const now = new Date();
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
  default: async ({ request, url }) => {
    const now = new Date();
    await expireStaleOrders(now);

    const form = await request.formData();
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "lokal";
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
      customerPhone: form.get("customerPhone"),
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

    const phone = normalizePhone(parsed.output.customerPhone);
    if (!phone) {
      return fail(400, {
        message: "Nomor WhatsApp tidak sah. Gunakan format 08… atau +62…",
      });
    }
    if (!isServiceCity(parsed.output.city)) {
      return fail(400, { message: "Kota atau kabupaten di luar area layanan." });
    }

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
    const created = await createOrder({
      code,
      customerName: parsed.output.customerName,
      customerPhone: phone,
      email: parsed.output.email,
      address: parsed.output.address,
      city: parsed.output.city,
      lat: parsed.output.lat,
      lng: parsed.output.lng,
      courier: parsed.output.courier,
      deliveryDate: parsed.output.deliveryDate,
      note: parsed.output.note || null,
      items: parsed.output.items,
      now,
      paymentTimeoutMinutes,
    });
    if (!created.ok) {
      return fail(400, {
        message: "Stok berubah saat checkout. Periksa kembali keranjang Anda.",
      });
    }

    const dokuConfig = loadDokuConfig(process.env);
    if (dokuConfig) {
      const lineItems = parsed.output.items.map((item) => {
        const product = products.get(item.productId);
        return {
          name: product?.name ?? "Barang",
          quantity: item.qty,
          price: product?.priceIdr ?? 0,
        };
      });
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
              email: parsed.output.email,
              address: parsed.output.address,
              city: parsed.output.city,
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
          message: `Halaman bayar DOKU belum bisa dibuka${detail === "" ? "" : ` (${detail})`}. Pesanan Anda tersimpan — coba bayar dari halaman pesanan.`,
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
