<script lang="ts">
	// Produk — daftar ringkas. Ketuk produk untuk membuka halaman
	// ubah detail/foto/harga/stok; produk baru lewat halaman Tambah produk.
	import { formatRupiah, formatWeight } from '#lib/format';

	let { data } = $props();

	let products = $derived.by(() => {
		const photosByProduct = new Map<number, string>();
		for (const photo of data.photos) {
			if (!photosByProduct.has(photo.product_id)) {
				photosByProduct.set(photo.product_id, `/api/foto/${photo.id}?w=600`);
			}
		}
		return data.products.map((product) => ({
			...product,
			photo: photosByProduct.get(product.id) ?? null,
		}));
	});
</script>

<svelte:head>
	<title>Produk · KURMAPLUS Admin</title>
</svelte:head>

<main class="wrap">
	<header class="admin-head">
		<h1>Produk</h1>
		<p class="muted page-sub">
			Daftar produk beserta harga dan stoknya. Ketuk produk untuk mengubah detail, foto, dan stok.
		</p>
	</header>

	<div class="section-head">
		<h2>Daftar produk</h2>
		<a class="btn-mini is-rust" href="/admin/produk/tambah">Tambah produk</a>
	</div>

	{#each products as product (product.id)}
		<a class="surface product-line" href={`/admin/produk/${product.id}`}>
			{#if product.photo}
				<img class="photo-thumb" src={product.photo} alt="" width="64" height="64" />
			{/if}
			<div class="row-main">
				<div class="row-l1">
					{product.name}
					{#if product.is_best_seller}<span class="badge badge-alert">Best seller</span>{/if}
					{#if !product.is_active}<span class="badge badge-off">Nonaktif</span>{/if}
				</div>
				<div class="row-l2 tabular">
					{formatWeight(product.weight_grams)} · {formatRupiah(product.price_idr)}{#if product.reseller_price_idr} · Reseller {formatRupiah(product.reseller_price_idr)}{/if} · stok {product.stock}
					{#if product.stock < data.threshold}<span class="badge badge-alert">Stok menipis</span>{/if}
				</div>
			</div>
			<div class="row-side" aria-hidden="true">›</div>
		</a>
	{/each}

</main>

<div class="page-foot-space"></div>
