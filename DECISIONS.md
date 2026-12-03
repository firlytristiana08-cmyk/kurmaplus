# Keputusan implementasi

Catatan untuk setiap penyimpangan dari PRD dan setiap nilai yang masih sementara.
Aturan 5 PRD: dependensi baru hanya masuk bila alasannya dicatat di berkas ini.

## Aturan pemilik (wajib dipatuhi)

| Tanggal | Aturan |
| --- | --- |
| 2026-12-03 (diperbarui 2026-12-03) | **PR dan merge ke `main` dilakukan otomatis setelah gerbang lulus** — `npm run lint` 0 temuan, `npm run check` 0 error dan 0 warning, `npm test` seluruhnya lulus, dan `npm run build` sukses. Alurnya: commit di branch aktif → push → buat PR → merge ke `main`, lalu laporkan hasil dan status build kepada pemilik. Aturan ini menggantikan aturan awal pada hari yang sama ("jangan membuat PR dan jangan merge ke `main` tanpa perintah eksplisit pemilik"); pemilik memilihnya lewat dialog setelah diberi tahu risikonya. Aturan "bertanya dulu" tetap berlaku untuk memulai perubahan dan untuk data produksi; setelah pemilik menyetujui suatu perubahan, langkah commit/push/PR/merge tidak ditanyakan lagi. |
| 2026-12-03 | **Bersifat kritis demi kebaikan proyek dan bertanya dulu kepada pemilik sebelum perubahan apa pun** — berkas di repo, data produksi, commit/push, maupun perilaku pratinjau. Query baca, menjalankan tes, dan memeriksa log bukan perubahan. Temuan yang berisiko disampaikan apa adanya beserta pilihan dan akibatnya. |

## Penyimpangan dari PRD (diputuskan bersama lewat instruksi pengguna)

| Hal | PRD | Implementasi | Alasan |
| --- | --- | --- | --- |
| Alamat katalog | `/` | `/` = layar masuk (splash), katalog di `/katalog` | Pengguna meminta layar masuk "sebelum masuk ke portal pelanggan" dan tombol Beli Kurma mengarah ke katalog. |
| Tata letak desktop | Konten maksimal 960 px, checkout dua kolom | Selalu satu kolom gaya mobile (maksimal 430 px) di tengah, latar memenuhi layar | Instruksi pengguna: "tampilan nya seperti mobile, saat responsive apapun". |
| Warna tombol & wordmark | Karamel `#A4511C`, plus karamel | Tombol dan "PLUS" `#AB3710`, teks `#2D264B` | Mockup yang disetujui pengguna (ukur piksel), berlaku untuk seluruh portal. |
| Styling | Tailwind CSS 4 | CSS tulisan tangan dengan token warna persis PRD | Tampilan sudah disetujui pengguna lewat mockup; transisi ke Tailwind berisiko mengubah hasil yang disetujui. Nol dependensi build styling. |
| PWA | `@vite-pwa/sveltekit` | Manifest + service worker tulisan tangan di `static/` | Perilaku cache sudah disetujui pengguna (jaringan-dulu untuk teks); plugin menambah konfigurasi yang tidak bisa diuji di sandbox. |
| Gambar | `@sveltejs/enhanced-img` | WebP statis hasil optimasi | Kebutuhan ukuran sudah dipenuhi lewat optimasi manual. |
| ORM | Drizzle + drizzle-kit | `src/lib/server/db.ts` dengan antarmuka gaya D1 (`prepare().bind().all/run`) atas `node:sqlite` | Berjalan penuh di sandbox tanpa wrangler; SQL yang sama dipakai saat dipindah ke D1. Skema tetap SQL bacaan di `db/migrations`. |
| Tes E2E | Playwright | Tidak dipasang | Sandbox memblokir unduhan browser Playwright; verifikasi alur lewat pratinjau dan tes unit. |
| Foto produk | Foto asli pemilik, tanpa gambar AI | Sementara memakai foto hasil generate, **wajib diganti foto asli pemilik sebelum rilis** | PRD melarang foto produk AI untuk rilis; pemilik belum mengirim foto. Kolom `photo` sudah siap untuk penukaran. |
| Basis data | Supabase (PRD semula Cloudflare D1, diperbarui atas permintaan pengguna) | Skema 7 tabel + data 3 produk/9 varian/pengaturan dimasukkan ke proyek Supabase `dmwtrtcehxjcweoanbsx` | Aplikasi pratinjau membaca database lokal (jaringan sandbox tidak menjangkau Supabase); lapisan `src/lib/server/db` memakai SQL yang sama dan tinggal diarahkan ke Supabase saat deployment. |
| Driver basis data | PRD menetapkan Drizzle ORM | `pg` (node-postgres) di balik lapisan `Db` sendiri di `src/lib/server/db`; kueri tetap SQL mentah bertipe `?` yang diterjemahkan ke `$n` | `pg` mapan dan parser tipe-nya bisa dikontrol penuh (waktu/tanggal/angka besar disamakan dengan SQLite). Drizzle ditunda agar kueri yang sudah teruji tidak ditulis ulang; penggantian ORM tetap terbuka lewat antarmuka `Db`. |
| Pemilihan driver | — | `KURMAPLUS_DB=supabase` (ketat) / `sqlite` / `auto` (bawaan): auto memakai Supabase bila kredensial ada (`.dev.vars.local` → `DATABASE_URL`/`SUPABASE_PROJECT_REF`+`SUPABASE_DB_PASSWORD`), dan hanya di luar produksi jatuh ke SQLite lokal bila Supabase tidak terjangkau | Jaringan sandbox pratinjau tidak dapat menjangkau supabase.co; di produksi koneksi langsung ke Supabase dipakai dan galat koneksi tidak boleh diam-diam jatuh ke basis data lain. |

## Dependensi (alasan singkat)

| Paket | Alasan (merujuk PRD) |
| --- | --- |
| `valibot` | PRD: validasi skema yang sama di server dan klien, ukuran kecil. |
| `leaflet` | PRD: peta penandaan lokasi di checkout, tile OSM gratis. |
| `vitest` | PRD: logika uang, jadwal, stok, signature wajib bertes. |
| `@biomejs/biome` | PRD: lint dan format satu alat. |
| SvelteKit, Svelte, adapter-auto, adapter-cloudflare, vite, typescript, svelte-check | PRD: tumpukan inti. `vite build` memakai adapter-cloudflare (target produksi = Cloudflare Workers); adapter-auto dipakai pada `vite dev`/`vite preview` dan bila `KURMAPLUS_ADAPTER=auto`. |
| — | Aturan lingkungan (keputusan pemilik, 2026-11-16; dikoreksi 2026-12-03) | Pratinjau Arena dijalankan dari server **development** (`npm run dev`). **Produksi = Cloudflare Workers** (Worker `kurmaplus` → `kurmaplus.com`; deploy lewat Cloudflare Builds setelah PR digabung ke `main`, lihat `GO-LIVE.md`) — dikoreksi 2026-12-03 atas jawaban pemilik: produksi berjalan di Cloudflare Workers, bukan Vercel. Jangan menyajikan build produksi di pratinjau dan jangan men-deploy tanpa perintah pemilik. |
| — | Klien dev stabil (vite.config) | Middleware `devStableClient` menyajikan `/@vite/client` pengganti (tanpa websocket/ping/muat ulang) dan `/_app/version.json` yang stabil, khusus server dev | Klien Vite bawaan memuat ulang halaman sendiri saat koneksi putus-nyambung lewat proksi pratinjau → tampilan "hilang-muncul" berulang. Gaya CSS tetap ter-inject (updateStyle/removeStyle dipertahankan). |

## Nilai sementara (tanda "(belum ditentukan)" di PRD — diisi pemilik lewat tabel settings sebelum rilis)

| Pengaturan | Nilai awal sekarang | Sumber PRD |
| --- | --- | --- |
| Batas pesan masuk jadwal | Kamis 23.59 Asia/Jakarta | BR-02 "usulan" — dipakai apa adanya. |
| Batas waktu bayar | 60 menit | BR-12. |
| Kapasitas per tanggal kirim | 20 pesanan | BR-04 "(belum ditentukan)". |
| Batas koordinat Jabodetabek | lat −6,95..−5,85; lng 106,25..107,45 | BR-05. |
| Nomor WhatsApp pemilik | `6281234567890` | "(belum ditentukan)" — baris `settings` key `whatsapp_owner`. |
| Harga & stok 9 varian | Lihat `db/seed.sql` | Harga tidak tercantum di PRD; angka pasar sementara, wajib dikonfirmasi pemilik. |
| Pilihan ukuran varian | 500 gr, 1 kg, 3 kg per produk | Skenario PRD menyebut 500 gr/1 kg (keluarga) dan 3 kg/5 kg (partai); 9 varian = 3 produk × 3 ukuran. |

## Penyimpanan lokal sandbox

Database berkas SQLite di `.data/kurmaplus.db` (gitignored) dibuat otomatis dari `db/migrations` + `db/seed.sql` saat pertama diakses. Di Cloudflare, `src/lib/server/db.ts` dipindah ke binding D1 dengan SQL yang sama.

## 2026-11-15 — Akar matinya interaksi preview: stub klien dev membuang `__DEFINES__`
Gejala: halaman ter-SSR rapi, tautan biasa jalan, semua interaksi JS mati; pita diagnostik menunjuk error berurutan `__SVELTEKIT_PAYLOAD__ is not defined`, lalu `__SVELTEKIT_PATHS_BASE__ is not defined`. Rantai sebab: Vite 8 menetapkan konstanta `define` (semua `__SVELTEKIT_*`) sebagai global lewat injeksi `__DEFINES__` pada modul `/@vite/client` bawaan; `DEV_CLIENT_STUB` (pengganti anti-kedip dari `84aeb76`) menggantikan modul itu TANPA injeksi tersebut → setiap modul klien melempar ReferenceError saat evaluasi → hidrasi tak pernah mulai. Perbaikan: (1) `devStableClient` kini menyuntikkan `try { globalThis.KEY = (VALUE); }` untuk seluruh `define` `__SVELTEKIT_*` dari konfigurasi ter-resolve di depan stub (22 konstanta, nilai asli) — anti-kedip utuh; (2) shim typeof-guard lengkap di `src/app.html` sebagai jaring pengaman (nilai sebenarnya menang); (3) panel diagnostik `app.html` (dari entri sebelumnya) yang membuktikan rantai ini dari browser pengguna. Verifikasi: `/@vite/client` berisi 22 penetapan global, sintaks OK, semua rute 200, 24/24 tes. Pembelajaran: `define` Vite 8 TIDAK diganti secara tekstual untuk modul klien di dev (lihat `vite:define` yang melewati `consumer === "client"`) — satu-satunya saluran adalah klien dev; mengganti klien itu berarti mewarisi kewajiban injeksinya.

## 2026-11-15 — Akselerasi "cuaca lokal": ratakan gelombang modul + memo gzip
Delay dev preview = 80 permintaan modul bergelombang (tiap lapis import menunggu lapis sebelumnya) × RTT proksi, bukan CPU server (HTML 48ms). Paket: (1) modulepreload di app.html untuk entry.js, app.js, nodes/0..10.js, error-template (URL persis = dedupe) — semua lapis mulai diunduh paralel sejak detik pertama; (2) memoisasi gzip per-isi-modul (LRU 24) — reload tanpa kompresi ulang; (3) server.warmup SEMUA rute. Aset gambar/font: no-cache (304) sejak putaran sebelumnya; kode tetap no-store. Bila kelak menambah/menghapus rute, perbarui daftar node di app.html (preload yang salah = hanya kecil, tidak merusak).

## 2026-12-03 — Aturan pemilik baru + koreksi host produksi

- Aturan pemilik bertambah: kritis dan bertanya dulu sebelum perubahan apa pun (lihat tabel "Aturan pemilik").
- Koreksi: produksi berjalan di **Cloudflare Workers**, bukan Vercel. Baris "Aturan lingkungan" dan baris dependensi SvelteKit diperbarui. `vite.config.ts` (adapter-cloudflare untuk `vite build`) dan `GO-LIVE.md` sudah sesuai dengan keadaan ini; Vercel hanya jalur rollback.

## 2026-12-03 — PR dan merge otomatis

- Aturan "jangan membuat PR dan jangan merge ke `main` tanpa perintah eksplisit" dicabut dan diganti: setiap perubahan yang sudah disetujui pemilik langsung dibawa sampai merge ke `main` setelah gerbang lulus (lint, svelte-check, tes, build).
- Merge ke `main` memicu Cloudflare Builds, jadi setiap perubahan otomatis ikut ter-deploy ke produksi bila build-nya sukses.
- Build `main` yang gagal dilaporkan segera kepada pemilik. Kegagalan build `main` pada 2026-12-03 ternyata berasal dari akun Cloudflare duplikat, bukan dari akun produksi (lihat bagian "Akun Cloudflare produksi").

## 2026-12-03 — Worker dev `kurmaplus-dev` dihapus

- Pemilik menghapus Worker `kurmaplus-dev` dari Cloudflare. Alasannya: Worker itu memakai database produksi dan Hyperdrive yang sama, sehingga pesanan uji, login admin, dan migrasi dari Worker dev ikut mengubah data produksi.
- Sisa konfigurasinya di repo ikut dihapus: `wrangler.dev.jsonc`, skrip `build:dev` dan `deploy:dev`, cabang `KURMAPLUS_ENV` di `vite.config.ts`, blok tes `wrangler.dev.jsonc`, serta penyebutannya di `GO-LIVE.md`, `docs/secrets-deploy.md`, dan `wrangler.jsonc`.
- Secret DOKU sandbox yang tersimpan di Worker itu hilang bersama Worker-nya. Kalau kelak ingin lingkungan uji lagi, buat Worker baru dengan database terpisah; jangan memakai database produksi.

## 2026-12-03 — Akun Cloudflare produksi

- Akun produksi adalah `c579cbdfc20cb68871aad963491712b8` (Worker `kurmaplus` → `kurmaplus.com`). Dikonfirmasi pemilik.
- Akun `51d610944c78cb704ae245e95015756f` juga tersambung ke repo ini dan punya Worker bernama `kurmaplus` yang selalu gagal build. Akun itu bukan produksi; sambungan GitHub-nya akan diputus pemilik (per 2026-12-03 belum dikonfirmasi).
- Selama dua akun masih tersambung, check run "Workers Builds: kurmaplus" di GitHub saling menimpa antar-akun. Yang terlihat di halaman commit belum tentu berasal dari akun produksi; status build produksi yang benar hanya bisa dipastikan dari dasbor akun `c579cbdf…`.
- Akun `c579cbdf…` tidak mem-build merge `17f6029` (PR #56); push ke `main` terlewat. Penyebabnya belum diketahui dan diuji ulang pada merge berikutnya.

## 2026-12-03 — Jalur Vercel dan Netlify dihapus

- Pemilik memutuskan Vercel dan Netlify tidak lagi dipakai. Kode dan konfigurasi yang tidak terpakai dihapus dari repo: `vercel.json`, dependensi `@sveltejs/adapter-vercel`, deteksi `VERCEL` dan `NETLIFY` di `vite.config.ts`, pengecekan `VERCEL`/`VERCEL_ENV` di `db.ts`, `doku.ts`, dan `doku-diag.ts`, serta tes yang bergantung padanya. Tidak ada berkas konfigurasi Netlify di repo.
- Yang tetap: `adapter-auto` (dipakai `vite dev`/`vite preview` dan bila `KURMAPLUS_ADAPTER=auto`), variabel `KURMAPLUS_ADAPTER`, dan skrip `scripts/check-db.mjs` (dijalankan oleh `prebuild`).
- Dampak ke produksi: tidak ada. Produksi berjalan di Cloudflare Workers dengan `DOKU_ENV=production` dan `PUBLIC_BASE_URL=https://kurmaplus.com`; pengaman fail-closed DOKU tetap diuji.
- PRD Portal Pelanggan masih menyebut hosting Vercel dan PRD Portal Admin menyebut Netlify; PRD tidak diubah karena itu dokumen rencana pemilik.
- Integrasi GitHub Vercel (check suite yang menggantung "queued") bukan kode repo; pelepasannya dilakukan di pengaturan GitHub.
