<script lang="ts">
	import { onMount } from 'svelte';
	import { photoSrcset } from '#lib/photos';
	import { cart } from '#lib/cart.svelte';
	import { formatRupiah, formatWeight } from '#lib/format';
	import PageFooter from '#lib/components/PageFooter.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { DEFAULT_OG_IMAGE, SITE_NAME, canonicalUrl } from '#lib/seo';
	import type { KatalogData } from './+page.server';

	let { data }: { data: KatalogData } = $props();

	// Keranjang disimpan di perangkat. Hidrasi harus menunggu browser, kalau
	// tidak angka di ikon keranjang berbeda antara HTML server dan klien.
	let siap = $state(false);
	let sliderEl = $state<HTMLDivElement | null>(null);
	let activeSlide = $state(0);
	let sliderPaused = false;
	const isReseller = $derived(Boolean(data.reseller));
	const hasFirstPromo = $derived(!isReseller && Boolean(data.promo?.enabled));
	const hasBundlingPromo = $derived(!isReseller && Boolean(data.bundlingPromo?.enabled));

	async function keluarReseller(): Promise<void> {
		await fetch('/api/otp/session', { method: 'DELETE' });
		window.location.reload();
	}
	const bannerCount = $derived((hasFirstPromo ? 1 : 0) + (hasBundlingPromo ? 1 : 0));

	onMount(() => {
		cart.hydrate();
		siap = true;

		if (bannerCount < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const timer = setInterval(() => {
			if (!sliderEl || sliderPaused) return;
			const next = activeSlide === 0 ? 1 : 0;
			const targetLeft = next === 0 ? 0 : sliderEl.scrollWidth - sliderEl.clientWidth;
			sliderEl.scrollTo({ left: targetLeft, behavior: 'smooth' });
		}, 5000);
		return () => clearInterval(timer);
	});

	function onSliderScroll(): void {
		if (!sliderEl) return;
		const maxScroll = sliderEl.scrollWidth - sliderEl.clientWidth;
		if (maxScroll <= 0) return;
		activeSlide = sliderEl.scrollLeft > maxScroll / 2 ? 1 : 0;
	}

	// Varian yang stoknya 0 tetap ditampilkan (pembeli perlu tahu produknya
	// ada), tetapi tombol "+" disembunyikan sama sekali — tombol abu-abu yang
	// tetap terlihat mengundang ketukan yang tidak menghasilkan apa-apa.
	// Menyembunyikan card-nya justru membuat katalog tampak kosong padahal
	// barangnya hanya sedang habis.
	const habis = (stok: number) => stok <= 0;

	function tambah(productId: number, nama: string, stok: number): void {
		if (habis(stok)) return;
		cart.add(productId, 1);
		window.dispatchEvent(
			new CustomEvent('kurma:toast', {
				detail: { message: `${nama} masuk keranjang`, tone: 'ok' },
			}),
		);
	}
</script>

<svelte:head>
	<title>Katalog Kurma Premium | KURMAPLUS</title>
	<meta
		name="description"
		content="Katalog kurma premium KURMAPLUS: Sukari, Ajwa Madinah, Tunisia, Ruthob, dan pilihan lainnya. Tersedia voucher promo pemesan pertama dan bundling."
	/>
	<link rel="canonical" href={canonicalUrl('/katalog')} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:locale" content="id_ID" />
	<meta property="og:title" content="Katalog Kurma Premium | KURMAPLUS" />
	<meta
		property="og:description"
		content="Katalog kurma premium KURMAPLUS: Sukari, Ajwa Madinah, Tunisia, Ruthob, dan pilihan lainnya. Tersedia voucher promo pemesan pertama dan bundling."
	/>
	<meta property="og:url" content={canonicalUrl('/katalog')} />
	<meta property="og:image" content={DEFAULT_OG_IMAGE} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content="Katalog Kurma Premium | KURMAPLUS" />
	<meta
		name="twitter:description"
		content="Katalog kurma premium KURMAPLUS: Sukari, Ajwa Madinah, Tunisia, Ruthob, dan pilihan lainnya. Tersedia voucher promo pemesan pertama dan bundling."
	/>
	<meta name="twitter:image" content={DEFAULT_OG_IMAGE} />
</svelte:head>

<PageHeader />

<Toast />

<main class="wrap">
	{#if data.reseller}
		<div class="reseller-bar" role="status">
			<div class="reseller-bar-copy">
				<strong>Mode Reseller Aktif · {data.reseller.name}</strong>
				<span>
					Harga B2B diterapkan{#if (data.resellerMinSubtotalIdr ?? 0) > 0} · Min. belanja {formatRupiah(data.resellerMinSubtotalIdr ?? 0)}{/if}
				</span>
			</div>
			<button type="button" class="reseller-exit" onclick={keluarReseller}>Keluar</button>
		</div>
	{/if}

	{#if bannerCount > 0}
		<section class="promo-wrap" aria-label="Promo KURMAPLUS">
			<div
				class="promo-strip"
				role="region"
				aria-roledescription="carousel"
				aria-label="Daftar promo"
				bind:this={sliderEl}
				onscroll={onSliderScroll}
				onpointerdown={() => (sliderPaused = true)}
				onpointerup={() => (sliderPaused = false)}
				onpointercancel={() => (sliderPaused = false)}
			>
				{#if hasFirstPromo && data.promo}
					<a class="promo-banner promo-first" href="#produk-katalog">
						<div class="promo-copy">
							<div class="promo-top">
								<span class="promo-pill">Pemesan Pertama</span>
								<span class="promo-cta">Klaim di Checkout</span>
							</div>
							<div class="promo-hero-line">
								<span class="promo-big-pct">{data.promo.percent}%</span>
								<span class="promo-big-label">DISKON</span>
							</div>
							<h2>Pesanan pertamamu jadi lebih hemat</h2>
							<p>
								{#if data.promo.minSubtotalIdr > 0}
									Min. belanja <strong>{formatRupiah(data.promo.minSubtotalIdr)}</strong> ·
								{/if}
								Potongan s.d. <strong>{formatRupiah(data.promo.maxDiscountIdr)}</strong>
							</p>
						</div>
					</a>
				{/if}

				{#if hasBundlingPromo && data.bundlingPromo}
					<a class="promo-banner promo-bundle" href="#produk-katalog">
						<div class="promo-copy">
							<div class="promo-top">
								<span class="promo-pill promo-pill-olive">Paket Bundling</span>
								<span class="promo-cta">Klaim di Checkout</span>
							</div>
							<div class="promo-hero-line">
								<span class="promo-big-pct">{data.bundlingPromo.percent}%</span>
								<span class="promo-big-label">HEMAT</span>
							</div>
							<h2>Campur 2+ varian kurma pilihan</h2>
							<p>
								Min. belanja <strong>{formatRupiah(data.bundlingPromo.minSubtotalIdr)}</strong> · Potongan s.d. <strong>{formatRupiah(data.bundlingPromo.maxDiscountIdr)}</strong>
							</p>
						</div>
					</a>
				{/if}
			</div>
			{#if bannerCount > 1}
				<div class="promo-dots" aria-hidden="true">
					<span class="promo-dot" class:is-active={activeSlide === 0}></span>
					<span class="promo-dot" class:is-active={activeSlide === 1}></span>
				</div>
			{/if}
		</section>
	{/if}

	<h1 id="produk-katalog" class="katalog-heading">Pilih produk</h1>

	<ul class="varian-list">
		{#each data.kartu as kartu, index (kartu.productId)}
			{@const nama = kartu.productName}
			{@const kosong = habis(kartu.stock)}
			<li style={`--stagger: ${Math.min(index, 7)};`}>
				<!-- Seluruh area card adalah tautan ke halaman produk. Tombol "+"
				     berada DI DALAM tautan dan menghentikan propagasi, supaya satu
				     ketukan tidak memicu dua hal sekaligus. -->
				<a class="kartu" href={`/kurma/${kartu.slug}`} class:kosong>
					<div class="foto">
						{#if kartu.foto}
							<img
								src={`/api/foto/${kartu.foto.id}?v=${kartu.foto.versi}`}
								srcset={photoSrcset(kartu.foto.id, kartu.foto.versi)}
								sizes="112px"
								alt={`Foto ${nama}`}
								width="224"
								height="224"
								loading="lazy"
								decoding="async"
							/>
						{:else}
							<div class="foto-kosong" role="img" aria-label={`Belum ada foto untuk ${nama}`}>
								<svg viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden="true">
									<path
										d="M4 7.5h3l1.4-2h7.2l1.4 2h3A1.5 1.5 0 0 1 21.5 9v9A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5Z"
										stroke="currentColor"
										stroke-width="1.6"
									/>
									<circle cx="12" cy="13" r="3.4" stroke="currentColor" stroke-width="1.6" />
								</svg>
								<span>Belum ada foto</span>
							</div>
						{/if}
						{#if kartu.isBestSeller}
							<span class="badge-best">Best seller</span>
						{/if}
					</div>

					<div class="isi">
						<h2>{kartu.productName}</h2>
						<p class="ukuran">{formatWeight(kartu.weightGrams)}</p>
						{#if isReseller && kartu.resellerPriceIdr && kartu.resellerPriceIdr > 0}
							<p class="harga tabular">
								<span class="harga-coret">{formatRupiah(kartu.priceIdr)}</span>
								<span class="harga-reseller">{formatRupiah(kartu.resellerPriceIdr)}</span>
							</p>
						{:else}
							<p class="harga tabular">{formatRupiah(kartu.priceIdr)}</p>
						{/if}
						<p class="meta">
							{#if kartu.sold > 0}
								<span>Terjual {kartu.sold}</span>
							{/if}
							{#if kosong}
								<span class="habis-label">Habis</span>
							{:else if kartu.stock <= 5}
								<span class="sisa">Sisa {kartu.stock}</span>
							{/if}
						</p>
					</div>

					{#if !kosong}
						<button
							type="button"
							class="tambah"
							disabled={!siap}
							aria-label={`Tambah ${nama} ke keranjang`}
							onclick={(event) => {
								event.preventDefault();
								event.stopPropagation();
								tambah(kartu.productId, nama, kartu.stock);
							}}
						>
							<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
								<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
							</svg>
						</button>
					{/if}
				</a>
			</li>
		{/each}
	</ul>
</main>

<PageFooter />

<style>
	.promo-wrap {
		margin-top: 1.125rem;
	}

	.promo-strip {
		display: flex;
		gap: 0.625rem;
		overflow-x: auto;
		scroll-snap-type: x mandatory;
		scrollbar-width: none;
		-webkit-overflow-scrolling: touch;
	}

	.promo-strip::-webkit-scrollbar {
		display: none;
	}

	.promo-banner {
		position: relative;
		flex: 0 0 100%;
		scroll-snap-align: start;
		display: flex;
		align-items: center;
		min-height: 168px;
		padding: 1.125rem 1.375rem;
		border-radius: 18px;
		border: 1px solid rgba(255, 250, 242, 0.25);
		overflow: hidden;
		text-decoration: none;
		color: #fffaf2;
		background-size: cover;
		background-position: right center;
		background-color: var(--ink);
		box-shadow:
			0 10px 26px rgba(36, 23, 16, 0.14),
			inset 0 1px 0 rgba(255, 255, 255, 0.2);
		transition:
			transform 180ms ease-out,
			box-shadow 180ms ease-out,
			border-color 180ms ease-out;
	}

	/* Efek sobekan tiket kupon halus di sisi kiri & kanan banner */
	.promo-banner::after {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: none;
		background:
			radial-gradient(circle 8px at 0 50%, var(--paper) 98%, transparent 100%),
			radial-gradient(circle 8px at 100% 50%, var(--paper) 98%, transparent 100%);
	}

	.promo-dots {
		display: flex;
		justify-content: center;
		gap: 0.375rem;
		margin-top: 0.625rem;
	}

	.promo-dot {
		width: 0.4375rem;
		height: 0.4375rem;
		border-radius: 999px;
		background: var(--sand);
		transition:
			width 200ms ease-out,
			background-color 200ms ease-out;
	}

	.promo-dot.is-active {
		width: 1.5rem;
		background: var(--rust);
	}

	.katalog-heading {
		margin: 1rem 0 0.75rem;
		font-size: 1.25rem;
		line-height: 1.25;
	}

	.promo-banner::before {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(
			100deg,
			rgba(46, 22, 12, 0.9) 0%,
			rgba(116, 40, 16, 0.72) 50%,
			rgba(36, 23, 16, 0.12) 100%
		);
	}

	.promo-bundle::before {
		background: linear-gradient(
			100deg,
			rgba(25, 36, 15, 0.9) 0%,
			rgba(68, 86, 38, 0.72) 50%,
			rgba(25, 36, 15, 0.12) 100%
		);
	}

	.promo-first {
		background-image: url('/images/banner-promo-pertama.webp');
	}

	.promo-bundle {
		background-image: url('/images/banner-promo-bundling.webp');
	}

	.promo-banner:hover {
		transform: translateY(-1px);
		box-shadow:
			0 14px 30px rgba(36, 23, 16, 0.18),
			inset 0 1px 0 rgba(255, 255, 255, 0.25);
	}

	.promo-banner:active {
		transform: scale(0.99);
	}

	.promo-banner:focus-visible {
		outline: 2px solid var(--rust);
		outline-offset: 2px;
	}

	.promo-copy {
		position: relative;
		z-index: 1;
		max-width: 74%;
		display: grid;
		gap: 0.25rem;
	}

	.promo-top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4375rem;
		margin-bottom: 0.125rem;
	}

	.promo-pill {
		display: inline-flex;
		align-items: center;
		padding: 0.1875rem 0.625rem;
		border-radius: 999px;
		background: rgba(36, 23, 16, 0.42);
		border: 1px solid rgba(255, 250, 242, 0.34);
		color: #fffaf2;
		font-size: 0.6875rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.promo-pill-olive {
		background: rgba(188, 214, 138, 0.2);
		border-color: rgba(214, 235, 173, 0.38);
	}

	.promo-cta {
		font-size: 0.6875rem;
		font-weight: 700;
		color: #ffe3b8;
		letter-spacing: 0.02em;
	}

	.promo-hero-line {
		display: flex;
		align-items: baseline;
		gap: 0.375rem;
		line-height: 1;
	}

	.promo-big-pct {
		font-family: 'Sora', system-ui, sans-serif;
		font-size: 2.125rem;
		font-weight: 800;
		color: #fffaf2;
		letter-spacing: -0.03em;
	}

	.promo-big-label {
		font-size: 0.75rem;
		font-weight: 800;
		letter-spacing: 0.12em;
		color: #ffd79e;
	}

	.promo-copy h2 {
		margin: 0;
		font-family: 'Sora', system-ui, sans-serif;
		font-weight: 700;
		font-size: 1rem;
		line-height: 1.25;
		color: #fffaf2;
		text-wrap: balance;
	}

	.promo-copy p {
		margin: 0;
		font-size: 0.78125rem;
		line-height: 1.35;
		color: rgba(255, 250, 242, 0.9);
		text-wrap: pretty;
	}

	.promo-copy strong {
		color: #ffe3b8;
		font-weight: 700;
	}

	/* Satu card per baris: foto kiri, teks tengah, tombol kanan. Pola ini
	   memberi ruang untuk nama produk + ukuran + harga + status stok tanpa
	   memaksa mata melompat antar kolom seperti pada grid dua kolom. */
	.varian-list {
		list-style: none;
		margin: 1rem 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.625rem;
	}

	.varian-list > li {
		animation: kartu-masuk 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
		animation-delay: calc(var(--stagger, 0) * 45ms);
	}

	@keyframes kartu-masuk {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.varian-list > li {
			animation: none;
		}
	}

	.kartu {
		display: grid;
		grid-template-columns: 7rem 1fr auto;
		align-items: center;
		gap: 0.75rem;
		padding: 0.625rem;
		background: var(--card);
		border: 1px solid var(--sand);
		border-radius: var(--radius-l);
		color: var(--ink);
		text-decoration: none;
		transition:
			border-color 220ms cubic-bezier(0.22, 1, 0.36, 1),
			transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.kartu:active {
		transform: scale(0.985);
	}

	.kartu:hover {
		border-color: var(--rust);
	}

	.kartu:focus-visible {
		outline: 2px solid var(--rust);
		outline-offset: 2px;
	}

	.kartu.kosong {
		/* Tetap terbaca, tetapi jelas tidak untuk dibeli. Kolom ketiga kosong
		   karena tombol "+" tidak dirender; padding kanan menjaga teks tidak
		   menempel di tepi card. */
		grid-template-columns: 7rem 1fr;
		padding-right: 1rem;
		opacity: 0.72;
	}

	.foto {
		position: relative;
		width: 7rem;
		height: 7rem;
		aspect-ratio: 1 / 1;
		overflow: hidden;
		border-radius: calc(var(--radius-l) - 0.375rem);
	}

	.foto img,
	.foto-kosong {
		width: 100%;
		height: 100%;
		aspect-ratio: 1 / 1;
		object-fit: cover;
		display: block;
	}

	.foto-kosong {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
		background: #f2eadb;
		background: color-mix(in srgb, var(--sand) 55%, var(--card));
		color: var(--redup);
		font-size: 0.6875rem;
		line-height: 1.2;
		text-align: center;
		padding: 0.25rem;
	}

	.badge-best {
		position: absolute;
		top: 0.25rem;
		left: 0.25rem;
		background: var(--rust);
		color: #fff;
		font-size: 0.6875rem;
		font-weight: 700;
		padding: 0.125rem 0.375rem;
		border-radius: 999px;
	}

	.isi {
		min-width: 0;
	}

	.isi h2 {
		font-size: 0.9375rem;
		margin: 0;
		/* Nama produk panjang tidak boleh mendorong tombol keluar layar. */
		overflow-wrap: anywhere;
	}

	.ukuran {
		margin: 0.0625rem 0 0;
		font-size: 0.8125rem;
		color: var(--redup);
	}

	.harga {
		margin: 0.25rem 0 0;
		font-size: 1rem;
		font-weight: 700;
		color: var(--rust);
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		flex-wrap: wrap;
	}

	.harga-coret {
		font-size: 0.82rem;
		font-weight: 500;
		color: var(--redup);
		text-decoration: line-through;
	}

	.harga-reseller {
		color: var(--olive);
		font-weight: 800;
	}

	.reseller-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin: 0 0 1rem;
		padding: 0.75rem 1rem;
		border-radius: var(--radius-m);
		background: var(--olive);
		color: var(--card);
	}

	.reseller-bar-copy {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		font-size: 0.82rem;
	}

	.reseller-bar-copy strong {
		font-size: 0.9rem;
	}

	.reseller-bar-copy span {
		opacity: 0.9;
	}

	.reseller-exit {
		flex: none;
		min-height: 36px;
		padding: 0.35rem 0.8rem;
		border-radius: 999px;
		border: 1px solid rgba(255, 253, 248, 0.45);
		background: transparent;
		color: var(--card);
		font-family: inherit;
		font-size: 0.8rem;
		font-weight: 700;
		cursor: pointer;
	}

	.meta {
		margin: 0.1875rem 0 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		font-size: 0.75rem;
		color: var(--redup);
	}

	.habis-label {
		font-weight: 700;
		color: var(--brick);
	}

	.sisa {
		font-weight: 600;
	}

	.tambah {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		border: 0;
		border-radius: 999px;
		background: var(--rust);
		color: #fff;
		cursor: pointer;
		transition:
			filter 220ms cubic-bezier(0.22, 1, 0.36, 1),
			transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.tambah:active:not(:disabled) {
		transform: scale(0.96);
	}

	.tambah:hover:not(:disabled) {
		filter: brightness(1.06);
	}

	.tambah:focus-visible {
		outline: 2px solid var(--ink);
		outline-offset: 2px;
	}

	/* Tombol hanya nonaktif sesaat sebelum keranjang terhidrasi di browser. */
	.tambah:disabled {
		background: #c9c3bc;
		background: color-mix(in srgb, var(--redup-lemah) 45%, var(--card));
	}

	/* Lebar card mengecil: foto ikut mengecil agar teks tetap terbaca. */
	@media (max-width: 380px) {
		.kartu {
			grid-template-columns: 5.5rem 1fr auto;
			gap: 0.5rem;
		}

		.kartu.kosong {
			grid-template-columns: 5.5rem 1fr;
		}

		.foto {
			width: 5.5rem;
			height: 5.5rem;
		}
	}
</style>
