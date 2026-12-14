import { type Actions, error, fail, redirect } from "@sveltejs/kit";
import { publicBaseUrl } from "#lib/server/base-url";
import { sendCustomerPaidEmail, sendOwnerPaidEmail } from "#lib/server/customer-email";
import {
  expireStaleOrders,
  getOrderByCode,
  getSettings,
  markPaidByInvoice,
  type OrderDetail,
  saveCheckoutUrl,
} from "#lib/server/db";
import { checkStatus, createCheckoutPayment, loadDokuConfig } from "#lib/server/doku";
import { dokuLineItemsWithDiscount } from "#lib/server/promo";
import { terlampaui } from "#lib/server/rate-limit";

export interface OrderPageData {
  order: OrderDetail;
  previewPayment: boolean;
  whatsappOwner: string;
  paymentDueMinutes: number;
  showStatusModal: boolean;
}

export const load = async ({ params, url }): Promise<OrderPageData> => {
  const now = new Date();
  await expireStaleOrders(now);
  const order = await getOrderByCode(params.kode);
  if (!order) {
    error(404, "Pesanan tidak ditemukan.");
  }
  const settings = await getSettings();
  const dokuConfig = loadDokuConfig(process.env);

  // FR-14: saat masih menunggu bayar, tanyakan status ke DOKU dulu.
  if (order.status === "pending_payment" && dokuConfig) {
    try {
      const status = await checkStatus(dokuConfig, order.code, now);
      if (status.transactionStatus === "SUCCESS") {
        const paid = await markPaidByInvoice(order.code, now);
        order.status = "paid";
        order.paidAt = now.toISOString();
        if (paid) {
          const baseUrl = publicBaseUrl(url.origin);
          await Promise.all([
            sendCustomerPaidEmail(order, {
              baseUrl,
              shopWhatsapp: settings.shop_whatsapp ?? settings.whatsapp_owner ?? "",
            }).catch(() => false),
            sendOwnerPaidEmail(order, { baseUrl }).catch(() => false),
          ]);
        }
      }
    } catch {
      // Notifikasi yang terlambat tetap akan tiba; tampilan memakai status tersimpan.
    }
  }

  return {
    order,
    previewPayment: dokuConfig === null,
    // Nomor toko berasal dari kunci yang memang bisa diedit admin
    // (Admin → Pengaturan → Nomor WhatsApp toko). Kunci lama `whatsapp_owner`
    // hanya dibaca sebagai cadangan; jangan pernah jatuh ke contoh angka.
    whatsappOwner: settings.shop_whatsapp ?? settings.whatsapp_owner ?? "",
    paymentDueMinutes: Number(settings.payment_timeout_minutes),
    // Kembali dari halaman bayar DOKU (?dari=pembayaran): tampilkan modal status.
    showStatusModal: url.searchParams.has("dari") || url.searchParams.has("status"),
  };
};

// Batas percobaan membuat sesi bayar per IP: cukup longgar untuk pembeli yang
// gagal sekali-dua kali, cukup ketat untuk membanjiri API DOKU.
const BATAS_BAYAR = { maks: 10, jendelaMs: 10 * 60 * 1000 };

export const actions: Actions = {
  // Sesi bayar baru — dipakai bila tombol bayar tadi gagal terhubung.
  bayar: async ({ params, url, request }) => {
    const kode = params.kode;
    if (!kode) {
      error(404, "Pesanan tidak ditemukan.");
    }
    // Setiap panggilan ke sini membuat sesi bayar baru di DOKU, yang punya
    // kuota. Tanpa pembatas, siapa pun yang tahu kode pesanan bisa membanjiri
    // API DOKU berulang kali. Batasnya per IP; lihat #lib/server/rate-limit.
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "lokal";
    if (terlampaui(`bayar:${ip}`, new Date(), BATAS_BAYAR)) {
      return fail(429, {
        message: "Terlalu banyak percobaan pembayaran. Tunggu sebentar lalu coba lagi.",
      });
    }
    const order = await getOrderByCode(kode);
    if (!order) {
      error(404, "Pesanan tidak ditemukan.");
    }
    if (order.status !== "pending_payment") {
      redirect(303, `/pesanan/${order.code}`);
    }
    const dokuConfig = loadDokuConfig(process.env);
    if (!dokuConfig) {
      redirect(303, `/pesanan/${order.code}`);
    }
    let paymentUrl: string;
    try {
      const payment = await createCheckoutPayment(dokuConfig, {
        invoiceNumber: order.code,
        amountIdr: order.totalIdr,
        paymentDueMinutes: Number((await getSettings()).payment_timeout_minutes),
        customer: {
          name: order.customerName,
          phone: order.customerPhone,
          ...(order.email ? { email: order.email } : {}),
          address: order.address,
          city: order.city,
        },
        callbackUrl: `${publicBaseUrl(url.origin)}/pesanan/${order.code}?dari=pembayaran`,
        notificationUrl: `${publicBaseUrl(url.origin)}/api/webhook/doku`,
        lineItems: dokuLineItemsWithDiscount(
          order.items.map((item) => ({
            name: item.name,
            quantity: item.qty,
            price: item.priceIdr,
          })),
          order.discountIdr,
          order.totalIdr,
          order.promoLabel?.startsWith("Promo Bundling")
            ? "Promo Bundling"
            : "Promo Pemesan Pertama",
        ),
      });
      await saveCheckoutUrl(order.code, payment.paymentUrl);
      paymentUrl = payment.paymentUrl;
    } catch (err) {
      const detail = err instanceof Error ? err.message : "";
      return fail(502, {
        message: `Halaman bayar DOKU belum bisa dibuka${detail === "" ? "" : ` (${detail})`}. Coba lagi dari halaman ini.`,
      });
    }
    // Penting: redirect() di SvelteKit MELEMPAR exception kontrol alur —
    // wajib di luar try/catch supaya tidak ikut tertangkap dan diubah jadi fail().
    redirect(303, paymentUrl, { external: true });
  },
};
