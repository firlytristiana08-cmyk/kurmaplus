<script lang="ts">
	import { enhance } from '$app/forms';
	import BackLink from '#lib/components/BackLink.svelte';
	import { adminEnhance } from '#lib/admin-feedback';
	import PhotoPicker from '#lib/components/admin/PhotoPicker.svelte';
	import type { PhotoTiers } from '#lib/photos';
	import { formatRupiah } from '#lib/format';

	let { data, form } = $props();

	let photos = $state<PhotoTiers[]>([]);
</script>

<svelte:head>
	<title>{data.product.name} · KURMAPLUS Admin</title>
</svelte:head>

<BackLink href="/admin/produk" />

<main class="wrap">
	<header class="admin-head">
		<h1>{data.product.name}</h1>
		<p class="row-l1 head-meta">
			{#if data.product.is_best_seller}<span class="badge badge-alert">Best seller</span>{/if}
			{#if !data.product.is_active}<span class="badge badge-off">Nonaktif</span>{/if}
			<span class="muted">Slug: /{data.product.slug}</span>
		</p>
		<form class="head-action" method="POST" action="?/produk" use:enhance={adminEnhance()}>
			<input type="hidden" name="active" value={data.product.is_active ? '0' : '1'} />
			<button class="btn-mini" type="submit">
				{data.product.is_active ? 'Nonaktifkan' : 'Aktifkan'}
			</button>
		</form>
	</header>

	{#if form?.message}
		<p class="error-box">{form.message}</p>
	{/if}

	<!-- Foto galeri -->
	<div class="section-head">
		<h2>Foto</h2>
	</div>
	<div class="surface">
		{#if data.photos.length === 0}
			<p class="muted">Belum ada foto.</p>
		{:else}
			<div class="photo-row">
				{#each data.photos as photo (photo.id)}
					<span class="photo-pick">
						<img class="photo-thumb" src={photo.src} alt="Foto produk" width="64" height="64" />
						<form
							method="POST"
							action="?/foto_hapus"
							use:enhance={adminEnhance('Foto dihapus.')}
							onsubmit={(event) => {
								if (!window.confirm('Hapus foto ini?')) event.preventDefault();
							}}
						>
							<input type="hidden" name="photo_id" value={photo.id} />
							<button class="btn-mini is-danger" type="submit">Hapus</button>
						</form>
					</span>
				{/each}
			</div>
		{/if}
		<form
			method="POST"
			action="?/foto_tambah"
			use:enhance={adminEnhance('Foto ditambahkan.')}
			onsubmit={(event) => {
				if (photos.length === 0) {
					event.preventDefault();
					window.alert('Pilih minimal satu foto.');
				}
			}}
		>
			<PhotoPicker bind:photos />
			{#each photos as photo, index (index)}
				<input type="hidden" name="photos" value={JSON.stringify(photo)} />
			{/each}
			<div class="btn-row">
				<button class="btn-mini is-rust" type="submit">Tambah foto</button>
			</div>
		</form>
	</div>

	<!-- Detail & Harga -->
	<div class="section-head">
		<h2>Detail &amp; harga</h2>
	</div>
	<form class="surface" method="POST" action="?/detail" use:enhance={adminEnhance()}>
		<div class="field">
			<label for="nama-{data.product.id}">Nama produk</label>
			<input id="nama-{data.product.id}" name="name" type="text" value={data.product.name} required />
		</div>
		<div class="field">
			<label for="desc-{data.product.id}">Deskripsi (tampil di halaman produk)</label>
			<textarea id="desc-{data.product.id}" name="description" rows="5" required>{data.product.description}</textarea>
		</div>
		<div class="field-inline">
			<label for="weight-{data.product.id}" class="muted">Berat (gram)</label>
			<input
				id="weight-{data.product.id}"
				class="input-s"
				name="weight"
				type="number"
				min="1"
				step="1"
				value={data.product.weight_grams}
				required
			/>
			<label for="price-{data.product.id}" class="muted">Harga retail (Rp)</label>
			<input
				id="price-{data.product.id}"
				class="input-m"
				name="price"
				type="text"
				inputmode="numeric"
				value={data.product.price_idr}
				required
			/>
			<span class="variant-price tabular">{formatRupiah(data.product.price_idr)}</span>
		</div>
		<div class="field-inline">
			<label for="reseller-price-{data.product.id}" class="muted">Harga reseller B2B (Rp)</label>
			<input
				id="reseller-price-{data.product.id}"
				class="input-m"
				name="reseller_price"
				type="text"
				inputmode="numeric"
				placeholder="Kosongkan jika sama"
				value={data.product.reseller_price_idr ?? ''}
			/>
			{#if data.product.reseller_price_idr}
				<span class="variant-price tabular">{formatRupiah(data.product.reseller_price_idr)}</span>
			{/if}
		</div>
		<div class="field">
			<label for="sort-{data.product.id}">Urutan tampil di katalog (kecil = lebih dulu)</label>
			<input id="sort-{data.product.id}" name="sort_order" type="number" min="0" step="1" value={data.product.sort_order} />
		</div>
		<div class="field">
			<label for="best-{data.product.id}">Tanda Best seller di katalog</label>
			<select id="best-{data.product.id}" name="best">
				<option value="0" selected={data.product.is_best_seller ? undefined : true}>Tidak</option>
				<option value="1" selected={data.product.is_best_seller ? true : undefined}>Ya, tampilkan</option>
			</select>
		</div>
		<div class="btn-row">
			<button class="btn-mini is-rust" type="submit">Simpan detail</button>
		</div>
	</form>

	<!-- Stok -->
	<div class="section-head">
		<h2>Stok</h2>
	</div>
	<div class="surface">
		<div class="row-l2 tabular">
			Stok tersedia {data.product.stock} · terkunci {data.product.locked}
			{#if data.product.stock < data.threshold}
				<span class="badge badge-alert">
					<svg class="mk" viewBox="0 0 12 12" aria-hidden="true"><path d="M0.5 0.5 11.5 11.5M11.5 0.5 0.5 11.5" stroke="currentColor" stroke-width="2.4" /></svg>
					Stok menipis
				</span>
			{/if}
		</div>
		<form
			method="POST"
			action="?/stok"
			use:enhance={adminEnhance('Stok disesuaikan.', { reset: true })}
			onsubmit={(event) => {
				const reason = event.currentTarget.querySelector<HTMLInputElement>('input[name="reason"]');
				if (!reason || reason.value.trim() === '') {
					event.preventDefault();
					window.alert('Alasan penyesuaian stok wajib diisi.');
				}
			}}
		>
			<div class="btn-row">
				<input class="input-xs" name="delta" type="number" step="1" value="0" aria-label="Selisih stok" />
				<input class="input-grow" name="reason" type="text" placeholder="Alasan (wajib)" aria-label="Alasan penyesuaian" />
				<button class="btn-mini is-rust" type="submit">Sesuaikan stok</button>
			</div>
		</form>
	</div>

	<!-- Hapus produk -->
	<div class="section-head">
		<h2>Zona berbahaya</h2>
	</div>
	<div class="surface">
		<p class="muted">
			Hapus permanen menghilangkan produk, foto, dan riwayat stoknya. Item pesanan lama tetap
			tersimpan. Tidak bisa dibatalkan.
		</p>
		<form
			method="POST"
			action="?/hapus_produk"
			use:enhance={adminEnhance('Produk dihapus.')}
			onsubmit={(event) => {
				if (!window.confirm(`Hapus produk ${data.product.name}? Tidak bisa dibatalkan.`)) {
					event.preventDefault();
				}
			}}
		>
			<button class="btn-mini is-danger" type="submit">Hapus produk</button>
		</form>
	</div>
</main>

<div class="page-foot-space"></div>
