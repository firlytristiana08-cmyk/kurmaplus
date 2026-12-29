<script lang="ts">
	import { photoSrcset } from '#lib/photos';
import { goto } from '$app/navigation';
	import { formatRupiah, formatWeight } from '#lib/format';
	import { cart, setDirectBuy , clearDirectBuy} from '#lib/cart.svelte';
	import PageFooter from '#lib/components/PageFooter.svelte';
	import PersetujuanOngkir from '#lib/components/PersetujuanOngkir.svelte';
	import { stickyBar } from '#lib/sticky-bar';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { focusDialog } from '#lib/focus-dialog';
	import {
		DEFAULT_OG_IMAGE,
		SITE_NAME,
		SITE_ORIGIN,
		buildProductJsonLd,
		canonicalUrl,
		safeJsonLd,
	} from '#lib/seo';
	import type { ProductData } from './+page.server';

	let { data }: { data: ProductData } = $props();

	let qty = $state(1);

	// Galeri foto (slide) + tampilan foto penuh.
	let galleryEl = $state<HTMLElement | null>(null);
	let activeSlide = $state(0);
	let lightbox = $state<number | null>(null);
	let lightboxEl = $state<HTMLElement | null>(null);
	let lightboxIndex = $state(0);
	let cartDialog = $state(false);

	const product = $derived(data.product);
	const isReseller = $derived(Boolean(data.reseller));
	const displayPriceIdr = $derived(
		isReseller && product.resellerPriceIdr && product.resellerPriceIdr > 0
			? product.resellerPriceIdr
			: product.priceIdr
	);
	const productUrl = $derived(canonicalUrl(`/kurma/${encodeURIComponent(product.slug)}`));
	const productDesc = $derived(
		`${product.name} (${formatWeight(product.weightGrams)}), ${formatRupiah(product.priceIdr)}. ${product.description.slice(0, 120)}`,
	);
	const productImage = $derived(
		data.photos[0]?.src
			? data.photos[0].src.startsWith('http')
				? data.photos[0].src
				: `${SITE_ORIGIN}${data.photos[0].src}`
			: DEFAULT_OG_IMAGE,
	);
	const productLd = $derived(
		`<script type="application/ld+json">${safeJsonLd(
			buildProductJsonLd({
				name: product.name,
				slug: product.slug,
				description: product.description,
				priceIdr: product.priceIdr,
				stock: product.stock,
				imageUrl: productImage,
			}),
		)}<\/script>`,
	);

	$effect(() => {
		cart.hydrate();
	});

	function addToCart(): void {
		if (product.stock < 1) return;
		cart.add(product.id, qty);
		cartDialog = true;
	}

	// "Beli langsung" juga melewati dialog persetujuan ongkir, karena checkout
	// yang dibuka tetap memakai Grab/Gojek dengan ongkir dibayar ke kurir.
	let setujuTerbuka = $state(false);

	function buyNow(): void {
		if (product.stock < 1) return;
		// Isi "beli langsung" disiapkan lebih dulu; checkout baru dibuka
		// setelah pembeli menyetujui ketentuan ongkir.
		setDirectBuy([{ productId: product.id, qty }]);
		setujuTerbuka = true;
	}

	function lanjutKeCheckout(): void {
		setujuTerbuka = false;
		// Beli langsung: checkout hanya item ini — keranjang tidak ikut dan
		// tidak disentuh.
		goto('/checkout?beli=1');
	}

	// Batal: barang "beli langsung" yang tadi disiapkan dibuang lagi, supaya
	// tidak tertinggal dan diam-diam terpakai pada kunjungan berikutnya.
	function batalPersetujuan(): void {
		setujuTerbuka = false;
		clearDirectBuy();
	}

	function slideIndexOf(track: HTMLElement): number {
		return Math.round(track.scrollLeft / (track.clientWidth || 1));
	}

	function onGalleryScroll(): void {
		if (galleryEl) activeSlide = slideIndexOf(galleryEl);
	}

	function goToSlide(index: number): void {
		galleryEl?.scrollTo({ left: index * (galleryEl.clientWidth || 1), behavior: 'smooth' });
	}

	function openLightbox(index: number): void {
		lightboxIndex = index;
		lightbox = index;
	}

	function closeLightbox(): void {
		lightbox = null;
	}

	function onLightboxScroll(): void {
		if (lightboxEl) lightboxIndex = slideIndexOf(lightboxEl);
	}

	function goLightboxSlide(index: number): void {
		lightboxEl?.scrollTo({ left: index * (lightboxEl.clientWidth || 1), behavior: 'smooth' });
	}

	$effect(() => {
		// Saat foto penuh tampil: kunci scroll halaman dan posisikan slide.
		if (lightbox !== null && lightboxEl) {
			document.body.style.overflow = 'hidden';
			lightboxEl.scrollTo({ left: lightboxIndex * (lightboxEl.clientWidth || 1) });
			return () => {
				document.body.style.overflow = '';
			};
		}
	});
</script>

<svelte:head>
	<title>{product.name} | KURMAPLUS</title>
	<meta name="description" content={productDesc} />
	<link rel="canonical" href={productUrl} />
	<meta property="og:type" content="product" />
	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:locale" content="id_ID" />
	<meta property="og:title" content={`${product.name} | KURMAPLUS`} />
	<meta property="og:description" content={productDesc} />
	<meta property="og:url" content={productUrl} />
	<meta property="og:image" content={productImage} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={`${product.name} | KURMAPLUS`} />
	<meta name="twitter:description" content={productDesc} />
	<meta name="twitter:image" content={productImage} />
	{@html productLd}
</svelte:head>

<PageHeader />

<main class="wrap">
	<article>
		{#if data.photos.length > 1}
			<div class="gallery-wrap">
				<div
					class="gallery"
					role="group"
					aria-label={`Foto ${product.name}`}
					bind:this={galleryEl}
					onscroll={onGalleryScroll}
				>
					{#each data.photos as photo, index (photo.id)}
						<button type="button" class="slide" onclick={() => openLightbox(index)}>
							<img
								src={photo.src}
								srcset={photoSrcset(photo.id, photo.versi)}
								sizes="(max-width: 720px) 92vw, 520px"
								alt={`Foto ${product.name} ${index + 1}`}
								width="600"
								height="600"
								loading={index === 0 ? 'eager' : 'lazy'}
								decoding="async"
							/>
						</button>
					{/each}
				</div>
				<div class="dots" role="group" aria-label="Pilih foto">
					{#each data.photos as photo, index (photo.id)}
						<button
							type="button"
							class="dot"
							class:is-active={index === activeSlide}
							aria-label={`Foto ${index + 1}`}
							onclick={() => goToSlide(index)}
						></button>
					{/each}
				</div>
			</div>
		{:else if product.photos[0]}
			<button type="button" class="photo-btn" onclick={() => openLightbox(0)}>
				<img
					class="photo"
					src={product.photos[0].src}
					srcset={photoSrcset(product.photos[0].id, product.photos[0].versi)}
					sizes="(max-width: 720px) 92vw, 520px"
					alt={`Foto ${product.name}`}
					width="430"
					height="430"
					decoding="async"
				/>
			</button>
		{:else}
			<div class="photo-placeholder" role="img" aria-label="Foto belum tersedia">
				<svg viewBox="0 0 24 24" width="40" height="40" fill="currentColor" aria-hidden="true">
					<path d="M7.3 8.7v-.4a4.7 4.7 0 0 1 9.4 0v.4h-2.3v-.4a2.4 2.4 0 0 0-4.8 0v.4H7.3Z" />
					<rect x="4.5" y="8" width="15" height="13.7" rx="2.7" />
				</svg>
			</div>
		{/if}
		<h1>{product.name}</h1>
		<p class="description">{product.description}</p>

		<hr class="divider" />

		<div class="product-summary">
			<div class="product-summary-main">
				<span class="size-weight">{formatWeight(product.weightGrams)}</span>
				{#if isReseller && product.resellerPriceIdr && product.resellerPriceIdr > 0}
					<span class="size-price tabular">
						<span style="font-size:0.85em; color:var(--muted); text-decoration:line-through; font-weight:500; margin-right:0.4rem;">{formatRupiah(product.priceIdr)}</span>
						<span style="color:var(--olive);">{formatRupiah(displayPriceIdr)}</span>
					</span>
				{:else}
					<span class="size-price tabular">{formatRupiah(product.priceIdr)}</span>
				{/if}
			</div>
			{#if product.stock < 1}
				<span class="badge badge-off">Habis</span>
			{:else if product.stock <= 5}
				<span class="badge badge-alert">Sisa {product.stock}</span>
			{/if}
		</div>

		<div class="qty-row">
			<span class="qty-label" id="qty-label">Jumlah</span>
			<div class="qty-stepper" role="group" aria-labelledby="qty-label">
				<button
					type="button"
					class="qty-btn"
					aria-label="Kurangi jumlah"
					disabled={qty <= 1}
					onclick={() => (qty = Math.max(1, qty - 1))}
				>
					<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
						<rect x="5" y="11" width="14" height="2.4" rx="1.2" />
					</svg>
				</button>
				<span class="qty-value tabular" aria-live="polite">{qty}</span>
				<button
					type="button"
					class="qty-btn"
					aria-label="Tambah jumlah"
					disabled={qty >= Math.min(99, product.stock)}
					onclick={() => (qty = Math.min(Math.min(99, product.stock), qty + 1))}
				>
					<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
						<rect x="5" y="11" width="14" height="2.4" rx="1.2" />
						<rect x="10.8" y="5" width="2.4" height="14" rx="1.2" />
					</svg>
				</button>
			</div>
		</div>
	</article>
</main>

<div class="sticky-bar" use:stickyBar>
	<div class="sticky-inner two-buttons">
		<button
			type="button"
			class="btn btn-secondary"
			onclick={addToCart}
			disabled={product.stock < 1}
		>
			<svg class="btn-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
				<path d="M7.3 8.7v-.4a4.7 4.7 0 0 1 9.4 0v.4h-2.3v-.4a2.4 2.4 0 0 0-4.8 0v.4H7.3Z" />
				<rect x="4.5" y="8" width="15" height="13.7" rx="2.7" />
			</svg>
			Keranjang
		</button>
		<button type="button" class="btn" onclick={buyNow} disabled={product.stock < 1}>
			Beli langsung
		</button>
	</div>
</div>

{#if lightbox !== null && data.photos.length > 0}
	<div
		class="lightbox"
		role="dialog"
		aria-modal="true"
		aria-label={`Foto ${product.name}`}
		tabindex="-1"
		use:focusDialog
		onclick={closeLightbox}
		onkeydown={(event) => event.key === 'Escape' && closeLightbox()}
	>
		<button type="button" class="lightbox-close" onclick={closeLightbox} aria-label="Tutup foto">
			<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
				<path
					d="M12 10.66 6.3 4.9 4.9 6.3l5.7 5.7-5.7 5.7 1.4 1.4 5.7-5.7 5.7 5.7 1.4-1.4-5.7-5.7 5.7-5.7-1.4-1.4-5.7 5.7Z"
				/>
			</svg>
		</button>
		<div
			class="lightbox-track"
			bind:this={lightboxEl}
			onscroll={onLightboxScroll}
			onclick={(event) => event.stopPropagation()}
			role="presentation"
		>
			{#each data.photos as photo, index (photo.id)}
				<img src={photo.src} srcset={photoSrcset(photo.id, photo.versi)} sizes="100vw" width="1000" height="1000" alt={`Foto ${product.name} ${index + 1}`} />
			{/each}
		</div>
		<div class="dots" role="group" aria-label="Pilih foto">
			{#each data.photos as photo, index (photo.id)}
				<button
					type="button"
					class="dot"
					class:is-active={index === lightboxIndex}
					aria-label={`Foto ${index + 1}`}
					onclick={() => goLightboxSlide(index)}
				></button>
			{/each}
		</div>
	</div>
{/if}

{#if cartDialog}
	<div
		class="cart-dialog"
		role="dialog"
		aria-modal="true"
		aria-labelledby="cart-dialog-title"
		tabindex="-1"
		use:focusDialog
		onclick={() => (cartDialog = false)}
		onkeydown={(event) => event.key === 'Escape' && (cartDialog = false)}
	>
		<div class="dialog-box" role="presentation" onclick={(event) => event.stopPropagation()}>
			<h2 id="cart-dialog-title">Berhasil dimasukkan ke keranjang</h2>
			<p class="dialog-item">
				{product.name} × {qty}
			</p>
			<div class="dialog-actions">
				<button type="button" class="btn btn-secondary" onclick={() => (cartDialog = false)}>
					Lanjut belanja
				</button>
				<a class="btn" href="/keranjang">Lihat keranjang</a>
			</div>
		</div>
	</div>
{/if}

<PersetujuanOngkir
	terbuka={setujuTerbuka}
	onlanjut={lanjutKeCheckout}
	onkembali={batalPersetujuan}
/>

<PageFooter />

<style>
	/* Foto mengikuti margin kiri-kanan yang sama seperti halaman lain. */
	.photo {
		width: 100%;
		height: auto;
		aspect-ratio: 1 / 1;
		object-fit: cover;
		border-radius: var(--radius-m);
	}

	article {
		padding-top: 0;
	}

	h1 {
		margin-top: 1.125rem;
	}

	.description {
		color: #493e35;
		color: color-mix(in srgb, var(--ink) 82%, var(--paper));
	}

	.product-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.875rem 1rem;
		margin-bottom: 1.125rem;
		border-radius: var(--radius-m);
		background: var(--card);
	}

	.product-summary-main {
		display: flex;
		align-items: baseline;
		gap: 0.625rem;
	}

	.size-weight {
		font-weight: 700;
		font-size: 1.0625rem;
	}

	.size-price {
		color: var(--rust);
		font-weight: 700;
		font-size: 1.0625rem;
	}

	.qty-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin: 0.5rem 0 0.5rem;
	}

	.qty-label {
		font-weight: 700;
	}

	.qty-stepper {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.qty-btn {
		width: 48px;
		height: 48px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1.5px solid var(--sand);
		border-radius: var(--radius-s);
		background: var(--card);
		color: var(--ink);
		cursor: pointer;
		transition:
			border-color 220ms cubic-bezier(0.22, 1, 0.36, 1),
			background-color 220ms cubic-bezier(0.22, 1, 0.36, 1),
			transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.qty-btn:active:not(:disabled) {
		transform: scale(0.95);
		background: var(--sand);
	}

	.qty-btn:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.qty-value {
		min-width: 2.5rem;
		text-align: center;
		font-weight: 700;
		font-size: 1.125rem;
	}

	.btn-icon {
		width: 1.25rem;
		height: 1.25rem;
	}

	/* Galeri foto yang bisa digeser. */
	.gallery-wrap {
		margin-bottom: 0.5rem;
	}

	.gallery {
		display: flex;
		overflow-x: auto;
		scroll-snap-type: x mandatory;
		border-radius: var(--radius-m);
		-webkit-overflow-scrolling: touch;
		scrollbar-width: none;
	}

	.gallery::-webkit-scrollbar {
		display: none;
	}

	.slide {
		flex: 0 0 100%;
		scroll-snap-align: start;
		padding: 0;
		border: none;
		background: none;
		cursor: zoom-in;
		display: block;
	}

	.slide img {
		width: 100%;
		height: auto;
		aspect-ratio: 1 / 1;
		object-fit: cover;
		border-radius: var(--radius-m);
		display: block;
	}

	.photo-placeholder {
		width: 100%;
		aspect-ratio: 1 / 1;
		display: flex;
		align-items: center;
		justify-content: center;
		background: #f2eadb;
		background: color-mix(in srgb, var(--sand) 55%, var(--card));
		border-radius: var(--radius-m);
		/* Ikon ini satu-satunya isi kotak → grafis bermakna, wajib ≥3:1.
		   `--ink` 35% hanya 2,10:1 terhadap latar ini. */
		color: var(--redup-lemah);
	}

	.photo-btn {
		padding: 0;
		border: none;
		background: none;
		cursor: zoom-in;
		display: block;
		width: 100%;
	}

	.dots {
		display: flex;
		justify-content: center;
		gap: 0.25rem;
		margin-top: 0.5rem;
	}

	.dot {
		width: 48px;
		height: 48px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: none;
		background: none;
		cursor: pointer;
	}

	.dot::before {
		content: '';
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: #c0b7ac;
		background: color-mix(in srgb, var(--ink) 25%, var(--paper));
	}

	/* Titik aktif di atas latar krem (galeri biasa). Di dalam lightbox
	   latarnya gelap, jadi warnanya ditimpa putih di aturan bawah. */
	.dot.is-active::before {
		width: 20px;
		border-radius: 999px;
		background: var(--rust);
	}

	/* Foto penuh (lightbox). */
	.lightbox {
		position: fixed;
		inset: 0;
		z-index: 80;
		background: rgba(36, 23, 16, 0.92);
		background: color-mix(in srgb, var(--ink) 92%, transparent);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		padding: 1rem;
	}

	.lightbox-close {
		position: absolute;
		top: 0.75rem;
		right: 0.75rem;
		width: 48px;
		height: 48px;
		border: none;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.14);
		color: #fff;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.lightbox-close:focus-visible {
		outline: 3px solid var(--paper);
		outline-offset: 2px;
	}

	.lightbox-track {
		display: flex;
		width: 100%;
		max-width: 430px;
		overflow-x: auto;
		scroll-snap-type: x mandatory;
		scrollbar-width: none;
	}

	.lightbox-track::-webkit-scrollbar {
		display: none;
	}

	.lightbox-track img {
		flex: 0 0 100%;
		scroll-snap-align: start;
		width: 100%;
		max-height: 70vh;
		object-fit: contain;
	}

	.lightbox .dots {
		margin: 0;
	}

	.lightbox .dot::before {
		background: rgba(255, 255, 255, 0.45);
	}

	.lightbox .dot.is-active::before {
		background: #fff;
	}

	/* Dialog berhasil masuk keranjang. */
	.cart-dialog {
		position: fixed;
		inset: 0;
		z-index: 90;
		background: rgba(36, 23, 16, 0.55);
		background: color-mix(in srgb, var(--ink) 55%, transparent);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1.25rem;
		animation: dialog-fade-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.dialog-box {
		width: 100%;
		max-width: 320px;
		background: var(--card);
		border-radius: var(--radius-m);
		padding: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		transform-origin: bottom center;
		animation: dialog-rise-in 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	@keyframes dialog-fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes dialog-rise-in {
		from {
			opacity: 0;
			transform: translateY(12px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.cart-dialog,
		.dialog-box {
			animation: none;
		}
	}

	.dialog-box h2 {
		margin: 0;
		font-size: 1.0625rem;
	}

	.dialog-item {
		margin: 0;
		font-size: 0.9375rem;
		color: #52463e;
		color: color-mix(in srgb, var(--ink) 78%, var(--paper));
	}

	.dialog-actions {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.625rem;
	}

	.dialog-actions .btn {
		justify-content: center;
		text-align: center;
	}

	/* Tombol bawah: keranjang + beli langsung. */
	.two-buttons {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.625rem;
	}

	.two-buttons .btn {
		justify-content: center;
	}

	/* Tombol keranjang: warna dasar kartu (isian solid, bukan transparan). */
	.two-buttons .btn-secondary {
		background: var(--card);
	}
</style>
