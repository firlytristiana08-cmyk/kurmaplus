<script lang="ts">
	import BackLink from '#lib/components/BackLink.svelte';
	// Pengaturan toko — dibaca oleh checkout pelanggan (AD-20).
	import { enhance } from '$app/forms';
	import { adminEnhance } from '#lib/admin-feedback';

	let { data, form } = $props();
	const s = $derived(data.settings);

	const closedDates = $derived.by(() => {
		try {
			const parsed = JSON.parse(s.closed_dates ?? '[]');
			return Array.isArray(parsed) ? parsed.join(', ') : '';
		} catch {
			return '';
		}
	});
</script>

<svelte:head>
	<title>Pengaturan · KURMAPLUS Admin</title>
</svelte:head>

<BackLink href="/admin/lainnya" />

<main class="wrap">
	<header class="admin-head">
		<h1>Pengaturan toko</h1>
		<p class="muted page-sub">
			Perubahan berlaku untuk pesanan baru (BA-10, BA-11) dan langsung dibaca checkout pelanggan.
		</p>
	</header>

	{#if form?.message}
		<p class="error-box">{form.message}</p>
	{/if}
	{#if form?.saved}
		<p class="info-box">Pengaturan tersimpan dan tercatat di log audit.</p>
	{/if}

	<form method="POST" action="?/simpan" use:enhance={adminEnhance()}>
		<div class="surface">
			<h2 class="card-title">Toko</h2>
			<div class="field">
				<label for="store_open">Keadaan toko</label>
				<select id="store_open" name="store_open">
					<option value="1" selected={s.store_open !== '0'}>Buka — checkout aktif</option>
					<option value="0" selected={s.store_open === '0'}>Tutup — checkout dinonaktifkan</option>
				</select>
			</div>
			<div class="field">
				<label for="closed_dates">Tanggal libur (pisahkan dengan koma)</label>
				<input id="closed_dates" name="closed_dates" type="text" value={closedDates} placeholder="2026-12-25, 2026-12-26" />
				<p class="hint">Tanggal ini hilang dari pilihan pembeli.</p>
			</div>
			<div class="field">
				<label for="shop_whatsapp">Nomor WhatsApp toko (format 62…)</label>
				<input id="shop_whatsapp" name="shop_whatsapp" type="text" inputmode="numeric" value={s.shop_whatsapp ?? ''} />
			</div>
		</div>

		<div class="surface">
			<h2 class="card-title">Pesanan &amp; stok</h2>
			<div class="field">
				<label for="order_cutoff_weekday">Batas pesan — hari (1 = Senin … 7 = Minggu)</label>
				<input id="order_cutoff_weekday" name="order_cutoff_weekday" type="text" inputmode="numeric" value={s.order_cutoff_weekday ?? '4'} />
			</div>
			<div class="field">
				<label for="order_cutoff_time">Batas pesan — jam (HH:MM)</label>
				<input id="order_cutoff_time" name="order_cutoff_time" type="text" value={s.order_cutoff_time ?? '23:59'} />
			</div>
			<div class="field">
				<label for="payment_timeout_minutes">Batas waktu bayar (menit)</label>
				<input id="payment_timeout_minutes" name="payment_timeout_minutes" type="text" inputmode="numeric" value={s.payment_timeout_minutes ?? '60'} />
			</div>
			<div class="field">
				<label for="daily_capacity">Kapasitas harian (pesanan)</label>
				<input id="daily_capacity" name="daily_capacity" type="text" inputmode="numeric" value={s.daily_capacity ?? '20'} />
			</div>
			<div class="field">
				<label for="low_stock_threshold">Ambang stok menipis</label>
				<input id="low_stock_threshold" name="low_stock_threshold" type="text" inputmode="numeric" value={s.low_stock_threshold ?? '10'} />
			</div>
		</div>

		<div class="surface">
			<h2 class="card-title">Promo pemesan pertama</h2>
			<p class="muted">
				Berlaku 1× per email (terverifikasi OTP), perangkat (cookie), dan batas IP 24 jam. Kosongkan
				atau isi <code>0</code> pada batas maksimal bila promo belum ingin aktif.
			</p>
			<div class="field">
				<label for="first_order_promo_enabled">Status promo</label>
				<select id="first_order_promo_enabled" name="first_order_promo_enabled">
					<option value="0" selected={s.first_order_promo_enabled !== '1'}>Nonaktif</option>
					<option value="1" selected={s.first_order_promo_enabled === '1'}>Aktif — bisa diklaim di checkout</option>
				</select>
			</div>
			<div class="field">
				<label for="first_order_promo_min_subtotal_idr">Minimal belanja (Rp)</label>
				<input
					id="first_order_promo_min_subtotal_idr"
					name="first_order_promo_min_subtotal_idr"
					type="text"
					inputmode="numeric"
					value={s.first_order_promo_min_subtotal_idr ?? '90000'}
				/>
			</div>
			<div class="field">
				<label for="first_order_promo_percent">Persentase diskon (%)</label>
				<input
					id="first_order_promo_percent"
					name="first_order_promo_percent"
					type="text"
					inputmode="numeric"
					value={s.first_order_promo_percent ?? '50'}
				/>
			</div>
			<div class="field">
				<label for="first_order_promo_max_idr">Batas potongan maksimal (Rp)</label>
				<input
					id="first_order_promo_max_idr"
					name="first_order_promo_max_idr"
					type="text"
					inputmode="numeric"
					value={s.first_order_promo_max_idr ?? '0'}
				/>
			</div>
		</div>

		<div class="surface">
			<h2 class="card-title">Promo bundling</h2>
			<p class="muted">
				Berlaku jika minimal belanja terpenuhi dan keranjang berisi minimal 2 varian produk berbeda
				(boleh beda jenis kurma atau beda gramasi). Isi <code>0</code> pada batas maksimal bila
				promo belum ingin aktif.
			</p>
			<div class="field">
				<label for="bundling_promo_enabled">Status promo</label>
				<select id="bundling_promo_enabled" name="bundling_promo_enabled">
					<option value="0" selected={s.bundling_promo_enabled !== '1'}>Nonaktif</option>
					<option value="1" selected={s.bundling_promo_enabled === '1'}>Aktif — bisa diklaim di checkout</option>
				</select>
			</div>
			<div class="field">
				<label for="bundling_promo_min_subtotal_idr">Minimal belanja (Rp)</label>
				<input
					id="bundling_promo_min_subtotal_idr"
					name="bundling_promo_min_subtotal_idr"
					type="text"
					inputmode="numeric"
					value={s.bundling_promo_min_subtotal_idr ?? '150000'}
				/>
			</div>
			<div class="field">
				<label for="bundling_promo_percent">Persentase diskon (%)</label>
				<input
					id="bundling_promo_percent"
					name="bundling_promo_percent"
					type="text"
					inputmode="numeric"
					value={s.bundling_promo_percent ?? '10'}
				/>
			</div>
			<div class="field">
				<label for="bundling_promo_max_idr">Batas potongan maksimal (Rp)</label>
				<input
					id="bundling_promo_max_idr"
					name="bundling_promo_max_idr"
					type="text"
					inputmode="numeric"
					value={s.bundling_promo_max_idr ?? '0'}
				/>
			</div>
		</div>

		<div class="surface">
			<h2 class="card-title">Reseller B2B</h2>
			<p class="muted">
				Berlaku untuk mitra yang masuk lewat <code>/reseller</code> dengan email terdaftar. Isi
				<code>0</code> bila tanpa minimal belanja.
			</p>
			<div class="field">
				<label for="reseller_min_subtotal_idr">Minimal belanja reseller (Rp)</label>
				<input
					id="reseller_min_subtotal_idr"
					name="reseller_min_subtotal_idr"
					type="text"
					inputmode="numeric"
					value={s.reseller_min_subtotal_idr ?? '1000000'}
				/>
			</div>
		</div>

		<div class="surface">
			<h2 class="card-title">Templat pesan WhatsApp</h2>
			<p class="muted">
				Tersedia variabel <code>{'{kode}'}</code>, <code>{'{nama}'}</code>, <code>{'{tanggal}'}</code>,
				dan <code>{'{nominal}'}</code>.
			</p>
			<div class="field">
				<label for="wa_konfirmasi">Konfirmasi pesanan</label>
				<textarea id="wa_konfirmasi" name="wa_konfirmasi">{data.waTemplates.konfirmasi ?? ''}</textarea>
			</div>
			<div class="field">
				<label for="wa_tagih">Tagih ongkir</label>
				<textarea id="wa_tagih" name="wa_tagih">{data.waTemplates.tagih_ongkir ?? ''}</textarea>
			</div>
			<div class="field">
				<label for="wa_pindah">Pindah tanggal</label>
				<textarea id="wa_pindah" name="wa_pindah">{data.waTemplates.pindah_tanggal ?? ''}</textarea>
			</div>
		</div>

		<button class="btn" type="submit">Simpan pengaturan</button>
	</form>
</main>

<div class="page-foot-space"></div>
