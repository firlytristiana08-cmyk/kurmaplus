<script lang="ts">
	import { formatRupiah, formatWeight } from '#lib/format';
	import { cart, type CartItem } from '#lib/cart.svelte';
	import PageFooter from '#lib/components/PageFooter.svelte';
	import { stickyBar } from '#lib/sticky-bar';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import PersetujuanOngkir from '#lib/components/PersetujuanOngkir.svelte';
	import { goto } from '$app/navigation';
	import type { CartData } from './+page.server';

	let { data }: { data: CartData } = $props();

	// Dialog persetujuan ongkir muncul SEBELUM pindah ke checkout. Ongkir
	// Grab/Gojek dibayar ke kurir, bukan termasuk total di halaman bayar —
	// pembeli harus setuju dulu agar tidak merasa ditagih dua kali.
	let setujuTerbuka = $state(false);

	function bukaPersetujuan(event: MouseEvent): void {
		// Diperlakukan sebagai tautan biasa bila JavaScript belum jalan:
		// tanpa ini, pembeli yang menunggu hidrasi tetap bisa ke checkout.
		event.preventDefault();
		setujuTerbuka = true;
	}

	function lanjutKeCheckout(): void {
		setujuTerbuka = false;
		goto('/checkout');
	}

	$effect(() => {
		cart.hydrate();
	});

	interface CartRow {
		item: CartItem;
		name: string;
		weightGrams: number;
		priceIdr: number;
		stock: number;
		photo: string | null;
		slug: string;
	}

	const isReseller = $derived(Boolean(data.reseller));

	const rows = $derived.by((): CartRow[] => {
		const found: CartRow[] = [];
		for (const item of cart.items) {
			const product = data.products.find((candidate) => candidate.id === item.productId);
			if (product) {
				const unitPrice =
					isReseller && product.resellerPriceIdr && product.resellerPriceIdr > 0
						? product.resellerPriceIdr
						: product.priceIdr;
				found.push({
					item,
					name: product.name,
					weightGrams: product.weightGrams,
					priceIdr: unitPrice,
					stock: product.stock,
					photo: product.photos[0]?.src ?? null,
					slug: product.slug
				});
			}
		}
		return found;
	});

	const subtotal = $derived(rows.reduce((sum, row) => sum + row.priceIdr * row.item.qty, 0));
</script>

<svelte:head>
	<title>Keranjang | KURMAPLUS</title>
	<meta name="robots" content="noindex, nofollow" />
	<meta name="description" content="Periksa barang belanjaan Anda sebelum checkout." />
</svelte:head>

<PageHeader />

<main class="wrap">
	<h1>Keranjang</h1>
	{#if data.reseller}
		<p class="reseller-note" role="status">
			Mode Reseller Aktif · <strong>{data.reseller.name}</strong>
		</p>
	{/if}

	{#if rows.length === 0}
		<p class="muted">Keranjang masih kosong.</p>
		<a class="btn" href="/katalog">Pilih kurma</a>
	{:else}
		<ul class="cart-list">
			{#each rows as row, index (row.item.productId)}
				<li class="cart-row" style={`--stagger: ${Math.min(index, 7)};`}>
					<img
						class="thumb"
						src={row.photo}
						alt=""
						width="72"
						height="72"
						loading="lazy"
					/>
					<div class="cart-info">
						<div class="row-head">
							<p class="name">{row.name}</p>
							<p class="line-total tabular">{formatRupiah(row.priceIdr * row.item.qty)}</p>
						</div>
						<p class="unit muted tabular">
							{formatWeight(row.weightGrams)} · {row.item.qty} × {formatRupiah(row.priceIdr)}
						</p>
						{#if row.stock < row.item.qty}
							<p class="error-text">Stok tinggal {row.stock}, kurangi jumlahnya.</p>
						{/if}
						<div class="row-actions">
							<div class="qty-stepper" role="group" aria-label={`Jumlah ${row.name}`}>
								<button
									type="button"
									class="qty-btn"
									aria-label="Kurangi jumlah"
									onclick={() => cart.setQty(row.item.productId, row.item.qty - 1)}>−</button
								>
								<span class="qty-value tabular">{row.item.qty}</span>
								<button
									type="button"
									class="qty-btn"
									aria-label="Tambah jumlah"
									disabled={row.item.qty >= Math.min(99, row.stock)}
									onclick={() => cart.setQty(row.item.productId, row.item.qty + 1)}>+</button
								>
							</div>
							<button
								type="button"
								class="remove-btn"
								onclick={() => cart.remove(row.item.productId)}>Hapus</button
							>
						</div>
					</div>
				</li>
			{/each}
		</ul>

		<div class="subtotal-row">
			<span>Subtotal</span>
			<strong class="tabular">{formatRupiah(subtotal)}</strong>
		</div>
	{/if}
</main>

<!-- Bilah tombol di luar .wrap agar lebarnya rata kiri-kanan seperti halaman lain. -->
{#if rows.length > 0}
	<div class="sticky-bar" use:stickyBar>
		<div class="sticky-inner">
			<!-- `href` tetap ada: tanpa JavaScript ini tautan biasa ke checkout.
			     Dengan JavaScript, klik ditahan dulu untuk dialog persetujuan. -->
			<a class="btn" href="/checkout" onclick={bukaPersetujuan}>Lanjut ke checkout</a>
		</div>
	</div>
{/if}

<PersetujuanOngkir
	terbuka={setujuTerbuka}
	onlanjut={lanjutKeCheckout}
	onkembali={() => (setujuTerbuka = false)}
/>

<PageFooter />

<style>
	.cart-list {
		list-style: none;
		margin: 1rem 0 0;
		padding: 0;
	}

	/* Dua kolom + total di baris sendiri. Lebar konten dibatasi 430 px
	   (.wrap), sedangkan deret tombol sentuh 48 px dan nominal tidak bisa
	   dipaksa mengecil — susunan tiga kolom membuat layar HP bergeser
	   ke kanan-kiri. */
	.cart-row {
		display: grid;
		grid-template-columns: 72px minmax(0, 1fr);
		column-gap: 0.75rem;
		row-gap: 0.375rem;
		padding: 1rem 0;
		border-bottom: 1px solid var(--sand);
		animation: cart-row-in 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
		animation-delay: calc(var(--stagger, 0) * 45ms);
	}

	@keyframes cart-row-in {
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
		.cart-row {
			animation: none;
		}
	}

	.reseller-note {
		margin: -0.25rem 0 1rem;
		padding: 0.6rem 0.9rem;
		border-radius: var(--radius-m);
		background: var(--olive);
		color: var(--card);
		font-size: 0.85rem;
	}

	.thumb {
		width: 72px;
		height: 72px;
		aspect-ratio: 1 / 1;
		object-fit: cover;
		border-radius: var(--radius-s);
	}

	.cart-info {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	/* Nama dan total satu baris — mata langsung menghubungkan produk dengan
	   harganya, dan kolom nominal sejajar lurus ke bawah antar-baris. */
	.row-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.name {
		flex: 1 1 auto;
		min-width: 0;
		font-weight: 700;
		margin: 0;
		overflow-wrap: anywhere;
	}

	.unit {
		margin: 0;
		white-space: nowrap;
	}

	.row-actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-top: 0.5rem;
	}

	.qty-stepper {
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}

	.qty-btn {
		width: 48px;
		height: 48px;
		border: 1.5px solid var(--sand);
		border-radius: var(--radius-s);
		background: var(--card);
		font-size: 1.125rem;
		font-weight: 700;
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
		min-width: 2rem;
		text-align: center;
		font-weight: 700;
	}

	.remove-btn {
		min-height: 48px;
		padding: 0 0.5rem;
		border: none;
		background: none;
		color: var(--brick);
		font-family: inherit;
		font-size: 0.875rem;
		font-weight: 700;
		cursor: pointer;
		text-decoration: underline;
		transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 200ms ease-out;
	}

	.remove-btn:active {
		transform: scale(0.96);
	}

	/* Angka tabular + lebar minimum tetap: nominal tidak bergeser kiri-kanan
	   saat jumlah ditekan, dan tepi kanan selalu sejajar dengan Subtotal. */
	.line-total {
		flex: 0 0 auto;
		min-width: 7.5rem;
		text-align: right;
		font-weight: 700;
		white-space: nowrap;
	}

	.subtotal-row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		padding: 1rem 0 0.25rem;
		font-size: 1.0625rem;
	}
</style>
