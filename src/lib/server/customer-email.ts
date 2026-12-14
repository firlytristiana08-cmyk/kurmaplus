// Email konfirmasi pembayaran ke pelanggan via Resend HTTP API.
//
// Aturan:
// - Dikirim hanya setelah status pesanan berubah ke `paid` (lunas).
// - Memuat No. Invoice (kode pesanan) + nomor WhatsApp (beserta 4 digit
//   terakhirnya) yang dibutuhkan di halaman /lacak, serta tautan langsung.
// - Kegagalan kirim atau RESEND_API_KEY yang kosong TIDAK boleh menggagalkan
//   konfirmasi pembayaran.
import { formatDateId, formatRupiah } from "#lib/format";
import { getOrderByCode, getSettings, type OrderDetail } from "./db";

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const DEFAULT_FROM = "KURMAPLUS <admin@kurmaplus.com>";
const DEFAULT_REPLY_TO = "admin@kurmaplus.com";
export const DEFAULT_OWNER_NOTIFY_EMAIL = "hasbidiqi16@gmail.com";
const SEND_TIMEOUT_MS = 4500;

export interface CustomerEmailContent {
  subject: string;
  html: string;
  text: string;
}

export interface SendCustomerEmailOptions {
  baseUrl: string;
  shopWhatsapp?: string;
  apiKey?: string;
  from?: string;
  replyTo?: string;
  fetchFn?: typeof fetch;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeBaseUrl(rawBaseUrl: string): string {
  return rawBaseUrl.replace(/\/+$/, "");
}

/** Menyusun isi email HTML + teks biasa untuk konfirmasi pesanan lunas. */
export function buildOrderPaidEmail(
  order: OrderDetail,
  options: Pick<SendCustomerEmailOptions, "baseUrl" | "shopWhatsapp">,
): CustomerEmailContent {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const trackUrl = `${baseUrl}/lacak?kode=${encodeURIComponent(order.code)}`;
  const orderUrl = `${baseUrl}/pesanan/${encodeURIComponent(order.code)}`;
  const deliveryLabel = formatDateId(order.deliveryDate);
  const totalLabel = formatRupiah(order.totalIdr);
  const whatsappClean = (options.shopWhatsapp ?? "").trim();

  const subject = `[KURMAPLUS] Pembayaran Lunas — No. Invoice ${order.code}`;

  const textItems = order.items
    .map((item) => `- ${item.qty}x ${item.name} (${formatRupiah(item.priceIdr * item.qty)})`)
    .join("\n");

  const textLines = [
    `Halo ${order.customerName},`,
    "",
    `Terima kasih, pembayaran Anda untuk pesanan ${order.code} sudah kami terima (LUNAS).`,
    "",
    "=== DATA UNTUK CEK / LACAK PESANAN ===",
    `No. Invoice / Kode Pesanan : ${order.code}`,
    `Halaman Lacak Pesanan      : ${trackUrl}`,
    `Lihat Pesanan Langsung     : ${orderUrl}`,
    "",
    "Klik tautan Lacak Pesanan atau masukkan No. Invoice / Kode Pesanan di atas pada halaman Lacak Pesanan kapan saja untuk memantau status pengemasan dan pengiriman.",
    "",
    "=== RINGKASAN PESANAN ===",
    textItems,
    ...(order.discountIdr > 0
      ? [
          `Subtotal      : ${formatRupiah(order.subtotalIdr)}`,
          `Promo         : -${formatRupiah(order.discountIdr)} (${order.promoLabel ?? "Promo Pemesan Pertama"})`,
        ]
      : []),
    `Total dibayar : ${totalLabel}`,
    `Kurir         : ${order.courier}`,
    `Jadwal kirim  : ${deliveryLabel}`,
    `Alamat tujuan : ${order.address}, ${order.city}`,
    ...(whatsappClean !== "" ? ["", `Butuh bantuan? Hubungi WhatsApp toko: ${whatsappClean}`] : []),
    "",
    "Salam hangat,",
    "KURMAPLUS",
  ];

  const htmlItems = order.items
    .map(
      (item) =>
        `<tr>
          <td style="padding:6px 0;border-bottom:1px solid #e7dac3;font-size:14px;color:#241710;">${item.qty}x ${escapeHtml(item.name)}</td>
          <td style="padding:6px 0;border-bottom:1px solid #e7dac3;font-size:14px;color:#241710;text-align:right;white-space:nowrap;">${escapeHtml(formatRupiah(item.priceIdr * item.qty))}</td>
        </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="id">
<body style="margin:0;padding:24px 12px;background:#f4ede0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#241710;line-height:1.5;">
  <div style="max-width:560px;margin:0 auto;background:#fffdf8;border:1px solid #e7dac3;border-radius:16px;overflow:hidden;">
    <div style="background:#241710;color:#fffdf8;padding:20px 24px;">
      <div style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;opacity:0.85;">KURMAPLUS</div>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:700;color:#fffdf8;">Pembayaran Lunas</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 14px;font-size:15px;">Halo <strong>${escapeHtml(order.customerName)}</strong>,</p>
      <p style="margin:0 0 18px;font-size:14px;color:#63574f;">
        Terima kasih, pembayaran Anda sudah kami terima. Simpan informasi berikut untuk mengecek status pengemasan dan pengiriman kapan saja:
      </p>

      <div style="background:#f4ede0;border:1px solid #e7dac3;border-radius:12px;padding:16px;margin-bottom:20px;">
        <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#63574f;margin-bottom:4px;">No. Invoice / Kode Pesanan (salin kode ini)</div>
        <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:22px;font-weight:700;letter-spacing:0.1em;color:#241710;">${escapeHtml(order.code)}</div>

        <div style="margin-top:16px;">
          <a href="${escapeHtml(trackUrl)}" style="display:inline-block;background:#ab3710;color:#fffdf8;text-decoration:none;font-weight:700;font-size:14px;padding:10px 18px;border-radius:12px;margin-right:8px;margin-bottom:8px;">Cek / Lacak Pesanan</a>
          <a href="${escapeHtml(orderUrl)}" style="display:inline-block;background:#fffdf8;color:#241710;border:1px solid #e7dac3;text-decoration:none;font-weight:700;font-size:14px;padding:9px 16px;border-radius:12px;margin-bottom:8px;">Lihat Pesanan Langsung</a>
        </div>
      </div>

      <h2 style="margin:0 0 8px;font-size:15px;color:#241710;">Ringkasan Pesanan</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:14px;">
        <tbody>${htmlItems}</tbody>
        <tfoot>
          ${
            order.discountIdr > 0
              ? `<tr>
                  <td style="padding:8px 0 0;font-size:14px;color:#63574f;">Subtotal</td>
                  <td style="padding:8px 0 0;font-size:14px;color:#63574f;text-align:right;white-space:nowrap;">${escapeHtml(formatRupiah(order.subtotalIdr))}</td>
                </tr>
                <tr>
                  <td style="padding:4px 0 0;font-size:14px;color:#4a5a2b;font-weight:700;">${escapeHtml(order.promoLabel ?? "Promo Pemesan Pertama")}</td>
                  <td style="padding:4px 0 0;font-size:14px;color:#4a5a2b;font-weight:700;text-align:right;white-space:nowrap;">-${escapeHtml(formatRupiah(order.discountIdr))}</td>
                </tr>`
              : ""
          }
          <tr>
            <td style="padding:10px 0 0;font-size:15px;font-weight:700;">Total Dibayar</td>
            <td style="padding:10px 0 0;font-size:15px;font-weight:700;text-align:right;white-space:nowrap;">${escapeHtml(totalLabel)}</td>
          </tr>
        </tfoot>
      </table>

      <div style="font-size:13px;color:#63574f;border-top:1px solid #e7dac3;padding-top:12px;">
        <div><strong style="color:#241710;">Kurir:</strong> ${escapeHtml(order.courier)}</div>
        <div><strong style="color:#241710;">Jadwal kirim:</strong> ${escapeHtml(deliveryLabel)}</div>
        <div><strong style="color:#241710;">Alamat:</strong> ${escapeHtml(order.address)}, ${escapeHtml(order.city)}</div>
        ${whatsappClean !== "" ? `<div style="margin-top:6px;"><strong style="color:#241710;">WhatsApp toko:</strong> ${escapeHtml(whatsappClean)}</div>` : ""}
      </div>
    </div>
  </div>
</body>
</html>`;

  return { subject, html, text: textLines.join("\n") };
}

/** Mengirim email lunas ke pelanggan lewat Resend. Selalu gagal-aman (return boolean). */
export async function sendCustomerPaidEmail(
  order: OrderDetail,
  options: SendCustomerEmailOptions,
): Promise<boolean> {
  const recipient = (order.email ?? "").trim();
  const apiKey = (options.apiKey ?? process.env.RESEND_API_KEY ?? "").trim();
  if (recipient === "" || apiKey === "") return false;

  const from = (options.from ?? process.env.EMAIL_FROM ?? DEFAULT_FROM).trim();
  const replyTo = (options.replyTo ?? DEFAULT_REPLY_TO).trim();
  const fetchFn = options.fetchFn ?? fetch;
  const content = buildOrderPaidEmail(order, options);

  try {
    const response = await fetchFn(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [recipient],
        reply_to: replyTo,
        subject: content.subject,
        html: content.html,
        text: content.text,
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Helper praktis saat pemanggil hanya punya kode pesanan (mis. aksi bayar manual admin). */
export async function sendCustomerPaidEmailByCode(
  code: string,
  baseUrl: string,
  apiKey?: string,
): Promise<boolean> {
  try {
    const [order, settings] = await Promise.all([getOrderByCode(code), getSettings()]);
    if (!order) return false;
    return await sendCustomerPaidEmail(order, {
      baseUrl,
      shopWhatsapp: settings.shop_whatsapp ?? settings.whatsapp_owner ?? "",
      apiKey,
    });
  } catch {
    return false;
  }
}

export interface SendOwnerEmailOptions {
  baseUrl: string;
  ownerEmail?: string;
  apiKey?: string;
  from?: string;
  fetchFn?: typeof fetch;
}

/** Menyusun email notifikasi pesanan lunas untuk pemilik toko. */
export function buildOwnerPaidEmail(
  order: OrderDetail,
  options: Pick<SendOwnerEmailOptions, "baseUrl">,
): CustomerEmailContent {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const adminOrderUrl = `${baseUrl}/admin/pesanan/${encodeURIComponent(order.code)}`;
  const deliveryLabel = formatDateId(order.deliveryDate);
  const totalLabel = formatRupiah(order.totalIdr);

  const subject = `[KURMAPLUS] Pesanan Baru Lunas — ${order.code} (${totalLabel})`;

  const textItems = order.items
    .map((item) => `- ${item.qty}x ${item.name} (${formatRupiah(item.priceIdr * item.qty)})`)
    .join("\n");

  const text = [
    `Pesanan baru telah LUNAS: ${order.code}`,
    "",
    `Pembeli       : ${order.customerName}`,
    `Email         : ${order.email ?? "-"}`,
    `Kurir         : ${order.courier}`,
    `Jadwal kirim  : ${deliveryLabel}`,
    `Alamat        : ${order.address}, ${order.city}`,
    ...(order.note ? [`Patokan       : ${order.note}`] : []),
    "",
    "Item pesanan:",
    textItems,
    ...(order.discountIdr > 0
      ? [
          `Subtotal      : ${formatRupiah(order.subtotalIdr)}`,
          `Promo         : -${formatRupiah(order.discountIdr)} (${order.promoLabel ?? "Promo"})`,
        ]
      : []),
    `Total dibayar : ${totalLabel}`,
    "",
    `Buka di Portal Admin: ${adminOrderUrl}`,
  ].join("\n");

  const htmlItems = order.items
    .map(
      (item) =>
        `<tr>
          <td style="padding:6px 0;border-bottom:1px solid #e7dac3;font-size:14px;color:#241710;">${item.qty}x ${escapeHtml(item.name)}</td>
          <td style="padding:6px 0;border-bottom:1px solid #e7dac3;font-size:14px;color:#241710;text-align:right;white-space:nowrap;">${escapeHtml(formatRupiah(item.priceIdr * item.qty))}</td>
        </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="id">
<body style="margin:0;padding:24px 12px;background:#f4ede0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#241710;line-height:1.5;">
  <div style="max-width:560px;margin:0 auto;background:#fffdf8;border:1px solid #e7dac3;border-radius:16px;overflow:hidden;">
    <div style="background:#4a5a2b;color:#fffdf8;padding:18px 24px;">
      <div style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;opacity:0.9;">KURMAPLUS ADMIN</div>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:700;color:#fffdf8;">Pesanan Baru Lunas — ${escapeHtml(order.code)}</h1>
    </div>
    <div style="padding:24px;">
      <div style="background:#f4ede0;border:1px solid #e7dac3;border-radius:12px;padding:14px 16px;margin-bottom:18px;font-size:14px;">
        <div><strong>Pembeli:</strong> ${escapeHtml(order.customerName)}</div>
        <div><strong>Email:</strong> ${escapeHtml(order.email ?? "-")}</div>
        <div><strong>Kurir:</strong> ${escapeHtml(order.courier)}</div>
        <div><strong>Jadwal kirim:</strong> ${escapeHtml(deliveryLabel)}</div>
        <div><strong>Alamat:</strong> ${escapeHtml(order.address)}, ${escapeHtml(order.city)}</div>
        ${order.note ? `<div><strong>Patokan:</strong> ${escapeHtml(order.note)}</div>` : ""}
      </div>

      <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
        <tbody>${htmlItems}</tbody>
        <tfoot>
          ${
            order.discountIdr > 0
              ? `<tr>
                  <td style="padding:8px 0 0;font-size:14px;color:#63574f;">Subtotal</td>
                  <td style="padding:8px 0 0;font-size:14px;color:#63574f;text-align:right;white-space:nowrap;">${escapeHtml(formatRupiah(order.subtotalIdr))}</td>
                </tr>
                <tr>
                  <td style="padding:4px 0 0;font-size:14px;color:#4a5a2b;font-weight:700;">${escapeHtml(order.promoLabel ?? "Promo")}</td>
                  <td style="padding:4px 0 0;font-size:14px;color:#4a5a2b;font-weight:700;text-align:right;white-space:nowrap;">-${escapeHtml(formatRupiah(order.discountIdr))}</td>
                </tr>`
              : ""
          }
          <tr>
            <td style="padding:10px 0 0;font-size:15px;font-weight:700;">Total Dibayar</td>
            <td style="padding:10px 0 0;font-size:15px;font-weight:700;text-align:right;white-space:nowrap;">${escapeHtml(totalLabel)}</td>
          </tr>
        </tfoot>
      </table>

      <a href="${escapeHtml(adminOrderUrl)}" style="display:inline-block;background:#ab3710;color:#fffdf8;text-decoration:none;font-weight:700;font-size:14px;padding:11px 20px;border-radius:12px;">Buka di Portal Admin</a>
    </div>
  </div>
</body>
</html>`;

  return { subject, html, text };
}

/** Mengirim notifikasi email ke pemilik toko setiap ada pesanan lunas. Gagal-aman. */
export async function sendOwnerPaidEmail(
  order: OrderDetail,
  options: SendOwnerEmailOptions,
): Promise<boolean> {
  const recipient = (
    options.ownerEmail ??
    process.env.OWNER_NOTIFY_EMAIL ??
    DEFAULT_OWNER_NOTIFY_EMAIL
  ).trim();
  const apiKey = (options.apiKey ?? process.env.RESEND_API_KEY ?? "").trim();
  if (recipient === "" || apiKey === "") return false;

  const from = (options.from ?? process.env.EMAIL_FROM ?? DEFAULT_FROM).trim();
  const replyTo = (order.email ?? DEFAULT_REPLY_TO).trim() || DEFAULT_REPLY_TO;
  const fetchFn = options.fetchFn ?? fetch;
  const content = buildOwnerPaidEmail(order, options);

  try {
    const response = await fetchFn(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [recipient],
        reply_to: replyTo,
        subject: content.subject,
        html: content.html,
        text: content.text,
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}
