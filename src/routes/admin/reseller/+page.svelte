<script lang="ts">
	import { enhance } from '$app/forms';
	import BackLink from '#lib/components/BackLink.svelte';
	import { adminEnhance } from '#lib/admin-feedback';

	let { data, form } = $props();
</script>

<svelte:head>
	<title>Mitra Reseller · KURMAPLUS Admin</title>
</svelte:head>

<BackLink href="/admin/lainnya" />

<main class="wrap">
	<header class="admin-head">
		<h1>Mitra Reseller (B2B)</h1>
		<p class="muted page-sub">
			Email yang aktif di sini bisa masuk lewat <code>/reseller</code> (verifikasi OTP) dan otomatis
			mendapat Harga Reseller B2B tanpa promo retail.
		</p>
	</header>

	{#if form?.message}
		<p class="error-box">{form.message}</p>
	{/if}

	<div class="section-head">
		<h2>Tambah mitra baru</h2>
	</div>
	<form
		class="surface"
		method="POST"
		action="?/tambah"
		use:enhance={adminEnhance('Mitra reseller ditambahkan.', { reset: true })}
	>
		<div class="field">
			<label for="res-name">Nama mitra / toko</label>
			<input id="res-name" name="name" type="text" placeholder="Mis. Toko Kurma Barokah" required />
		</div>
		<div class="field">
			<label for="res-email">Email terdaftar (untuk verifikasi OTP)</label>
			<input id="res-email" name="email" type="email" placeholder="mitra@email.com" required />
		</div>
		<div class="field">
			<label for="res-phone">Nomor WhatsApp (opsional)</label>
			<input id="res-phone" name="phone" type="tel" placeholder="0812..." />
		</div>
		<div class="field">
			<label for="res-note">Catatan (opsional)</label>
			<input id="res-note" name="note" type="text" placeholder="Mis. Area Bekasi, kirim rutin" />
		</div>
		<div class="btn-row">
			<button class="btn-mini is-rust" type="submit">Tambah reseller</button>
		</div>
	</form>

	<div class="section-head">
		<h2>Daftar mitra ({data.resellers.length})</h2>
	</div>
	<div class="surface">
		{#if data.resellers.length === 0}
			<p class="muted">Belum ada mitra reseller terdaftar.</p>
		{:else}
			{#each data.resellers as r (r.id)}
				<div class="row">
					<div class="row-main">
						<div class="row-l1">
							{r.name}
							{#if r.isActive}
								<span class="badge badge-ok">Aktif</span>
							{:else}
								<span class="badge">Nonaktif</span>
							{/if}
						</div>
						<div class="row-l2">
							{r.email}{#if r.phone} · {r.phone}{/if}{#if r.note} · {r.note}{/if}
						</div>
					</div>
					<div class="btn-row">
						<form
							method="POST"
							action="?/toggle"
							use:enhance={adminEnhance(r.isActive ? 'Akses reseller dinonaktifkan.' : 'Akses reseller diaktifkan.')}
						>
							<input type="hidden" name="id" value={r.id} />
							<input type="hidden" name="active" value={r.isActive ? '0' : '1'} />
							<button class="btn-mini" type="submit">
								{r.isActive ? 'Nonaktifkan' : 'Aktifkan'}
							</button>
						</form>
						<form
							method="POST"
							action="?/hapus"
							use:enhance={adminEnhance('Mitra reseller dihapus.')}
							onsubmit={(e) => {
								if (!window.confirm(`Hapus mitra ${r.name} (${r.email})?`)) e.preventDefault();
							}}
						>
							<input type="hidden" name="id" value={r.id} />
							<button class="btn-mini is-danger" type="submit">Hapus</button>
						</form>
					</div>
				</div>
			{/each}
		{/if}
	</div>
</main>

<div class="page-foot-space"></div>
