// Pratinjau/dev: cookie pihak ketiga diblokir di dalam iframe pratinjau, jadi
// sesi demo juga diterima lewat URL (?sesi=demo). Hook ini menerjemahkan
// parameter tersebut menjadi sesi untuk request berjalan (dan mengirim
// Set-Cookie sebagai cadangan bila browser menerimanya). Produksi tidak
// terpengaruh — parameter diabaikan di luar mode DEV.
import type { Handle } from "@sveltejs/kit/hooks";
import { setPlatformEnv } from "./lib/server/cf-env";

const DEV_TOKEN = "demo-owner";
const DEV_SESSION_PARAM = "sesi";
const DEV_SESSION_VALUE = "demo";

export const handle: Handle = async ({ event, resolve }) => {
  // Cloudflare Workers: binding (mis. Hyperdrive) hanya tersedia lewat env
  // runtime. Platform diteruskan apa adanya — setPlatformEnv menerima objek
  // env langsung maupun bentuk { env }.
  setPlatformEnv(event.platform);
  if (
    import.meta.env.DEV &&
    event.url.pathname.startsWith("/admin") &&
    event.url.searchParams.get(DEV_SESSION_PARAM) === DEV_SESSION_VALUE
  ) {
    event.cookies.set("kurma_admin_session", DEV_TOKEN, {
      path: "/",
      httpOnly: true,
      sameSite: "none",
      secure: true,
      maxAge: 60 * 60 * 8,
    });
  }
  const response = await resolve(event);
  // Header keamanan untuk SEMUA respons.
  //
  // Tanpa ini situs bisa di-embed di iframe milik domain lain (clickjacking:
  // tombol "Bayar" palsu di atas halaman kita) dan tidak ada lapisan kedua
  // bila suatu saat muncul celah XSS.
  //
  // CSP sengaja TIDAK memakai nonce/hash: SvelteKit menyisipkan skrip inline
  // untuk hidrasi dan data halaman, jadi `'unsafe-inline'` pada script tidak
  // bisa dihindari tanpa membongkar alur render. Yang tetap ditutup adalah
  // yang paling berbahaya di sini: framing, sniffing tipe, dan kebocoran
  // referrer. Nilai ini dipilih agar tidak ada yang rusak — bukan sebagai
  // nilai CSP paling ketat yang mungkin.
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      // Foto produk dilayani sebagai data: URI dari /api/foto.
      // Peta checkout (Leaflet) memuat tile sebagai <img> dari
      // tile.openstreetmap.org. Tanpa host itu pada direktif gambar, browser
      // memblokir semua tile dan peta tampil kosong.
      "img-src 'self' data: blob: https://tile.openstreetmap.org",
      "font-src 'self'",
      "connect-src 'self'",
      "frame-src 'self'",
      "form-action 'self' https://checkout.doku.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
    ].join("; "),
  );
  return response;
};
