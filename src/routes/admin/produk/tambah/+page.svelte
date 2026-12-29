<script lang="ts">
	import { enhance } from '$app/forms';
	import BackLink from '#lib/components/BackLink.svelte';
	import { adminEnhance } from '#lib/admin-feedback';
	import PhotoPicker from '#lib/components/admin/PhotoPicker.svelte';
	import type { PhotoTiers } from '#lib/photos';

	let { form } = $props();

	let photos = $state<PhotoTiers[]>([]);
</script>

<svelte:head>
	<title>Tambah produk · KURMAPLUS Admin</title>
</svelte:head>

<BackLink href="/admin/produk" />

<main class="wrap">
	<header class="admin-head">
		<h1>Tambah produk</h1>
		<p class="muted page-sub">
			Isi nama, deskripsi, foto, berat, harga, dan stok awal. Slug dan urutan tampil dibuat otomatis.
		</p>
	</header>

	{#if form?.message}
		<p class="error-box">{form.message}</p>
	{/if}

	<form method="POST" action="?/buat" use:enhance={adminEnhance('Produk baru ditambahkan.')}>
		<div class="surface">
			<div class="field">
				<label for="nama-baru">Nama produk</label>
				<input id="nama-baru" name="name" type="text" placeholder="Mis. Kurma Ajwa 1 kg" required />
			</div>
			<div class="field">
				<label for="desc-baru">Deskripsi (tampil di halaman produk)</label>
				<textarea id="desc-baru" name="description" rows="4" required></textarea>
			</div>
			<div class="field-inline">
				<input name="weight" type="number" min="1" step="1" placeholder="Berat (gram)" aria-label="Berat gram" required class="input-s" />
				<input name="price" type="text" inputmode="numeric" placeholder="Harga retail (Rp)" aria-label="Harga retail" required class="input-m" />
				<input name="reseller_price" type="text" inputmode="numeric" placeholder="Harga reseller B2B (opsional)" aria-label="Harga reseller B2B" class="input-m" />
				<input name="stock" type="number" min="0" step="1" placeholder="Stok awal" aria-label="Stok awal" value="0" required class="input-s" />
			</div>
			<PhotoPicker bind:photos />
			{#each photos as photo, index (index)}
				<input type="hidden" name="photos" value={JSON.stringify(photo)} />
			{/each}
		</div>

		<div class="btn-row">
			<button class="btn-mini is-rust" type="submit">Simpan produk</button>
			<a class="btn-mini" href="/admin/produk">Batal</a>
		</div>
	</form>
</main>

<div class="page-foot-space"></div>
