<script lang="ts">
	import PageFooter from '#lib/components/PageFooter.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { DEFAULT_OG_IMAGE, SITE_NAME, canonicalUrl } from '#lib/seo';

	const OWNER_WHATSAPP = '6281287350024';
	const WHATSAPP_URL = `https://wa.me/${OWNER_WHATSAPP}?text=${encodeURIComponent(
		'Halo KURMAPLUS, saya ingin bertanya tentang pemesanan kurma.'
	)}`;
	const STORE_ADDRESS =
		'Jl. Abdulrahman No.01 No.186, RT.3/RW.10, Cibubur, Kec. Ciracas, Kota Jakarta Timur, Daerah Khusus Ibukota Jakarta 13720';

	let copied = $state(false);
	let copyTimer: ReturnType<typeof setTimeout> | null = null;

	async function copyAddress(): Promise<void> {
		try {
			await navigator.clipboard.writeText(STORE_ADDRESS);
			copied = true;
			if (copyTimer) clearTimeout(copyTimer);
			copyTimer = setTimeout(() => {
				copied = false;
			}, 2500);
		} catch {
			/* clipboard tidak tersedia */
		}
	}
</script>

<svelte:head>
	<title>Cara pesan — KURMAPLUS</title>
	<meta name="description" content="Cara pesan, jadwal kirim, ongkir, dan kontak KURMAPLUS." />
	<link rel="canonical" href={canonicalUrl('/info')} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:locale" content="id_ID" />
	<meta property="og:title" content="Cara pesan — KURMAPLUS" />
	<meta property="og:description" content="Cara pesan, jadwal kirim, ongkir, dan kontak KURMAPLUS." />
	<meta property="og:url" content={canonicalUrl('/info')} />
	<meta property="og:image" content={DEFAULT_OG_IMAGE} />
</svelte:head>

<PageHeader />

<main class="wrap">
	<h1>Cara pesan</h1>

	<section class="surface">
		<h2>Langkahnya</h2>
		<ol class="steps">
			<li>
				Pilih kurma dan ukuran, lalu tekan <strong>Keranjang</strong> untuk mengumpulkan beberapa
				item, atau <strong>Beli langsung</strong> untuk langsung bayar item itu saja.
			</li>
			<li>Isi nama, nomor WhatsApp, email, alamat, dan pasang titik tujuan di peta.</li>
			<li>Pilih pengiriman COD, Grab, atau Gojek, lalu pilih tanggal kirim pada kalender.</li>
			<li>
				Bayar dengan QRIS lewat halaman DOKU. Ada batas waktu bayar sejak pesanan dibuat.
			</li>
			<li>Pantau pesanan dari halaman pesanan Anda atau menu Lacak pesanan.</li>
		</ol>
	</section>

	<section class="surface">
		<h2>Jadwal kirim</h2>
		<p>
			Untuk kurir <strong>Grab dan Gojek</strong>, pengiriman dilakukan setiap <strong>Sabtu dan Minggu</strong>
			hingga 4 minggu ke depan di area Jabodetabek. Pesanan sebelum <strong>Kamis 23.59</strong> dimulai
			dari akhir pekan yang sama; setelah itu dimulai dari akhir pekan berikutnya.
		</p>
		<p>
			Untuk pengiriman <strong>COD</strong>, Anda bebas memilih tanggal mulai <strong>besok (H+1)</strong>
			hingga 4 minggu ke depan (Senin–Minggu). Setiap tanggal kirim tetap memiliki batas jumlah pesanan harian.
		</p>
	</section>

	<section class="surface">
		<h2>Ongkir</h2>
		<p>
			Pengiriman memakai COD, Grab, atau Gojek. Ongkir mengikuti tarif pengiriman dan dibayar
			langsung saat barang datang — tidak termasuk total di halaman bayar. Jika ingin
			memperkirakan ongkir Grab atau Gojek lebih dulu, gunakan alamat toko pada bagian
			<strong>Kontak</strong> di bawah sebagai titik asal penjemputan.
		</p>
	</section>

	<section class="surface" aria-labelledby="kontak-heading">
		<h2 id="kontak-heading">Kontak &amp; lokasi toko</h2>
		<p>
			Ada pertanyaan, butuh bantuan, atau ingin mengubah pesanan setelah bayar? Hubungi langsung
			pemilik toko lewat WhatsApp.
		</p>
		<a class="btn wa-btn" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
			<svg class="btn-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
				<path
					d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.79 14.07c-.24.67-1.42 1.29-1.97 1.37-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.17-4.94-4.36-.15-.19-1.18-1.57-1.18-3s.75-2.12 1.02-2.41c.27-.29.59-.36.79-.36h.57c.18 0 .42-.07.66.5.24.59.82 2.02.89 2.17.07.15.12.32.02.51-.1.19-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.61.17.3.76 1.25 1.63 2.03 1.12 1 2.06 1.31 2.36 1.46.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.39-.25.66-.15.27.1 1.72.81 2.02.96.3.15.49.22.56.34.07.12.07.7-.17 1.37z"
				/>
			</svg>
			Chat WhatsApp pemilik (0812-8735-0024)
		</a>

		<hr class="kontak-divider" />

		<p class="store-label">
			<strong>Lokasi toko KURMAPLUS</strong> (untuk estimasi ongkir manual di aplikasi Grab atau
			Gojek):
		</p>
		<address class="store-address">
			{STORE_ADDRESS}
		</address>
		<button type="button" class="btn btn-secondary" onclick={copyAddress}>
			<svg class="btn-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
				<path
					d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"
				/>
			</svg>
			{copied ? 'Alamat toko tersalin' : 'Salin alamat toko'}
		</button>
	</section>
</main>

<PageFooter />

<style>
	.surface {
		margin-bottom: 1rem;
	}

	.steps {
		margin: 0;
		padding-left: 1.25rem;
	}

	.steps li {
		margin-bottom: 0.5rem;
	}

	.wa-btn {
		margin-top: 0.25rem;
	}

	.btn-icon {
		width: 1.125rem;
		height: 1.125rem;
		flex: none;
	}

	.kontak-divider {
		border: 0;
		border-top: 1px solid var(--sand);
		margin: 1.125rem 0;
	}

	.store-label {
		margin-bottom: 0.5rem;
	}

	.store-address {
		font-style: normal;
		padding: 0.75rem 0.875rem;
		margin-bottom: 0.75rem;
		background: var(--paper);
		border: 1px solid var(--sand);
		border-radius: var(--radius-s);
		font-size: 0.9375rem;
		line-height: 1.5;
		color: var(--ink);
		text-wrap: pretty;
	}
</style>
