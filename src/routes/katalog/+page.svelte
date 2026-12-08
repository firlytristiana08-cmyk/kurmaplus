<script lang="ts">
	import { onMount } from 'svelte';
	import { photoSrcset } from '#lib/photos';
	import { cart } from '#lib/cart.svelte';
	import { formatRupiah, formatWeight } from '#lib/format';
	import PageFooter from '#lib/components/PageFooter.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import type { KatalogData } from './+page.server';

	let { data }: { data: KatalogData } = $props();

	// Keranjang disimpan di perangkat. Hidrasi harus menunggu browser, kalau
	// tidak angka di ikon keranjang berbeda antara HTML server dan klien.
	let siap = $state(false);
	onMount(() => {
		cart.hydrate();
		siap = true;
	});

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
	<title>Katalog — KURMAPLUS</title>
	<meta name="description" content="Tiga kurma pilihan: sukari, ajwa, dan tunisia. Lihat harga dan ukuran." />
</svelte:head>

<PageHeader />

<Toast />

<main class="wrap">
	<section class="intro">
		<h1>Kurma enak untuk tiap hari — dikirim ke seluruh Jabodetabek.</h1>
	</section>

	<ul class="varian-list">
		{#each data.kartu as kartu (kartu.productId)}
			{@const nama = kartu.productName}
			{@const kosong = habis(kartu.stock)}
			<li>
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
						<p class="harga tabular">{formatRupiah(kartu.priceIdr)}</p>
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
	.intro {
		padding: 1.25rem 0 0.25rem;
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
