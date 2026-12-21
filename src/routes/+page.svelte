<script lang="ts">
	import {
		DEFAULT_OG_IMAGE,
		SITE_NAME,
		buildStoreJsonLd,
		canonicalUrl,
		safeJsonLd,
	} from '#lib/seo';

	const pageTitle = 'KURMAPLUS | Manisnya Sunnah, Berkahnya Ramadhan';
	const pageDesc =
		'Toko kurma premium pilihan: Sukari, Ajwa Madinah, Tunisia, Ruthob, dan lainnya. Pesan online mudah dengan voucher promo, kirim cepat ke Jabodetabek.';
	const pageUrl = canonicalUrl('/');
	const storeLd = `<script type="application/ld+json">${safeJsonLd(buildStoreJsonLd())}<\/script>`;
</script>

<svelte:head>
	<title>{pageTitle}</title>
	<meta name="description" content={pageDesc} />
	<link rel="canonical" href={pageUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:locale" content="id_ID" />
	<meta property="og:title" content={pageTitle} />
	<meta property="og:description" content={pageDesc} />
	<meta property="og:url" content={pageUrl} />
	<meta property="og:image" content={DEFAULT_OG_IMAGE} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={pageTitle} />
	<meta name="twitter:description" content={pageDesc} />
	<meta name="twitter:image" content={DEFAULT_OG_IMAGE} />
	<meta name="theme-color" content="#241710" />
	{@html storeLd}
	<link
		rel="preload"
		href="/images/new-bg-hp.avif"
		as="image"
		type="image/avif"
		media="(max-width: 639px)"
	/>
	<link
		rel="preload"
		href="/images/new-bg-tablet.avif"
		as="image"
		type="image/avif"
		media="(min-width: 640px) and (max-width: 1023px)"
	/>
	<link
		rel="preload"
		href="/images/new-bg-desktop.webp"
		as="image"
		type="image/webp"
		media="(min-width: 1024px)"
	/>
</svelte:head>

<main class="page">
	<div class="canvas">
		<!-- Art direction: tiap perangkat hanya mengunduh satu gambar sesuai
		     lebar layarnya agar akses publik tetap ringan. -->
		<picture>
			<source media="(min-width: 1024px)" srcset="/images/new-bg-desktop.webp" type="image/webp" />
			<source media="(min-width: 640px)" srcset="/images/new-bg-tablet.avif" type="image/avif" />
			<source media="(min-width: 640px)" srcset="/images/new-bg-tablet.webp" type="image/webp" />
			<source srcset="/images/new-bg-hp.avif" type="image/avif" />
			<source srcset="/images/new-bg-hp.webp" type="image/webp" />
			<img
				class="hero-bg"
				src="/images/new-bg-hp.webp"
				alt="Ilustrasi kampung Jakarta dengan Monas di kejauhan"
				width="940"
				height="1672"
				fetchpriority="high"
			/>
		</picture>

		<!-- Posisi kartu mengambang: ekor menghadap ke bawah, menunjuk tepat
		     ke ruko pada tiap latar (jangkar diukur per perangkat). -->
		<div class="card-anchor">
			<section class="card" aria-labelledby="brand">
				<div class="card-body">
					<div class="brand-row">
						<img class="logo" src="/images/logo-kurma.png" alt="" width="64" height="64" />
						<div class="brand-text">
							<h1 class="wordmark" id="brand">KURMA<span class="wordmark-plus">PLUS</span></h1>
							<p class="tagline">Manisnya Sunnah,<br />Berkahnya Ramadhan.</p>
						</div>
					</div>

					<a class="btn splash-btn" href="/katalog">
						<!-- Ikon tas belanja filled, warna mengikuti teks tombol (putih). -->
						<svg class="btn-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<path d="M7.3 8.7v-.4a4.7 4.7 0 0 1 9.4 0v.4h-2.3v-.4a2.4 2.4 0 0 0-4.8 0v.4H7.3Z" />
							<rect x="4.5" y="8" width="15" height="13.7" rx="2.7" />
						</svg>
						Beli Kurma
					</a>
				</div>
			</section>
		</div>
	</div>
</main>

<style>
	.page {
		margin: 0;
		min-height: 100vh;
		min-height: 100dvh;
		background: var(--ink);
	}

	.canvas {
		position: relative;
		isolation: isolate;
		width: 100%;
		height: 100vh;
		height: 100dvh;
		overflow: hidden;
		background: var(--ink);
	}

	.hero-bg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: center;
	}

	/* Jangkar posisi kartu: ekor (65,6% lebar kartu) menunjuk tepat ke ruko
	   pada tiap latar — ujung ekor dihitung dari puncak genteng ruko
	   (top dikurangi 24px = panjang ekor). */
	.card-anchor {
		position: absolute;
		left: 68%;
		top: calc(47% - 24px);
		width: min(250px, calc(100vw - 28px));
		transform: translate(-65.6%, -100%);
	}

	@media (min-width: 640px) {
		.card-anchor {
			left: 58.5%;
			top: calc(38% - 24px);
		}
	}

	@media (min-width: 1024px) {
		.card-anchor {
			left: 57%;
			top: calc(35% - 24px);
		}
	}

	@media (min-width: 1024px) and (min-aspect-ratio: 2/1) {
		/* Layar sangat lebar: crop vertikal mengangkat posisi ruko. */
		.card-anchor {
			top: calc(31% - 24px);
		}
	}

	@media (max-height: 560px) {
		/* Layar pendek (mis. HP lanskap): kartu tetap utuh terlihat, ekor
		   tetap menghadap badan ruko di bawahnya. */
		.card-anchor {
			top: calc(59% - 24px);
		}
	}

	.card {
		position: relative;
		padding: 1.25rem;
		border-radius: var(--radius-l);
		animation: rise-in 520ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	/* Lapisan 1 — siluet badan kartu + bayangan di luar saja. */
	.card::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background-color: rgb(255 255 255 / 0.88);
		border-radius: var(--radius-l);
		box-shadow:
			0 1px 0 0 rgb(255 255 255 / 0.9) inset,
			0 22px 30px -6px rgb(36 23 16 / 0.4),
			0 5px 10px -4px rgb(36 23 16 / 0.28);
	}

	/* Lapisan 2 — ekor segitiga menghadap ke bawah ke arah rumah. */
	.card::after {
		content: '';
		position: absolute;
		left: 65.6%;
		bottom: -24px;
		width: 4rem;
		height: 26px;
		z-index: -1;
		translate: -50% 0;
		background-color: rgb(255 255 255 / 0.88);
		clip-path: polygon(50% 100%, 0 0, 100% 0);
		filter: drop-shadow(0 6px 5px rgb(36 23 16 / 0.3));
	}

	.card-body {
		position: relative;
		z-index: 0;
		isolation: isolate;
	}

	.brand-row {
		display: flex;
		align-items: center;
		gap: 0.875rem;
	}

	.logo {
		display: block;
		flex: none;
		width: 4rem;
		height: 4rem;
		border-radius: 50%;
		object-fit: cover;
	}

	.brand-text {
		min-width: 0;
	}

	.wordmark {
		margin: 0;
		color: var(--ink);
		font-family: 'Sora', system-ui, sans-serif;
		font-size: 1.25rem;
		font-weight: 800;
		line-height: 1.15;
		letter-spacing: -0.01em;
	}

	.wordmark-plus {
		color: var(--rust);
	}

	.tagline {
		margin: 0.25rem 0 0;
		color: var(--ink);
		font-family: 'Sora', system-ui, sans-serif;
		font-size: clamp(0.6875rem, 2.9vw, 0.75rem);
		font-weight: 400;
		line-height: 1.35;
		white-space: nowrap;
	}

	/* Tombol utama memakai `.btn` global (radius, bayangan, keadaan aktif,
	   fokus). Dulu gaya itu disalin ulang di sini dengan radius 0.8125rem —
	   satu-satunya sisa nilai radius lepas di portal pelanggan. */
	.splash-btn {
		margin-top: 0.9375rem;
		padding-inline: 1rem;
	}

	.btn-icon {
		flex: none;
		width: 1.3125rem;
		height: 1.3125rem;
	}

	/* HP: kartu bubble diperkecil agar tidak mendominasi layar.
	   Tinggi ekor dan jangkar posisi tidak berubah (titik ekor tetap di ruko). */
	@media (max-width: 639px) {
		.card-anchor {
			width: min(212px, calc(100vw - 28px));
		}

		.card {
			padding: 0.9375rem;
		}

		.brand-row {
			gap: 0.625rem;
		}

		.logo {
			width: 3.125rem;
			height: 3.125rem;
		}

		.wordmark {
			font-size: 1.0625rem;
		}

		/* Tagline tepat 2 baris: putus di koma (br) tanpa lipatan lanjutan. */
		.tagline {
			font-size: 0.75rem;
			white-space: nowrap;
		}

		.card::after {
			width: 3.25rem;
		}

		.splash-btn {
			margin-top: 0.75rem;
		}
	}

	@keyframes rise-in {
		from {
			opacity: 0;
			transform: translateY(12px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
</style>
