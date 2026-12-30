<script lang="ts">
	import { tick } from 'svelte';
	// Detail pesanan — "layar menjawab: apa langkah berikut untuk satu pesanan?"
	// (PRD Portal Admin — AD-06..AD-14, BA-01..BA-07).
	import { enhance } from '$app/forms';
	import { adminEnhance } from '#lib/admin-feedback';
	import BackLink from '#lib/components/BackLink.svelte';
	import StatusBadge from '#lib/components/admin/StatusBadge.svelte';
	import type { OrderStatus } from '#lib/order-status';
	import { formatDateId, formatDateTimeId, formatRupiah } from '#lib/format';

	let { data, form } = $props();

	// Keadaan pesanan yang ditampilkan. Aksi mengembalikan pesanan terbaru
	// (`freshOrder`), jadi setelah berhasil kita cukup menimpanya — tanpa
	// memuat ulang seluruh data halaman (settings, daftar, dsb).
	let localOrder = $state<typeof data.order | null>(null);
	const order = $derived(localOrder ?? data.order);

	// Dipakai semua aksi di halaman ini supaya hasilnya langsung terpakai.
	const localEnhance = (pesan?: string) =>
		adminEnhance<{ order?: typeof data.order }>(pesan, {
			local: (hasil) => {
				if (hasil?.order) localOrder = hasil.order;
			},
		});

	const forward: Partial<Record<OrderStatus, OrderStatus>> = {
		paid: 'packed',
		packed: 'shipped',
		shipped: 'done',
	};
	const backward: Partial<Record<OrderStatus, OrderStatus>> = {
		packed: 'paid',
		shipped: 'packed',
		done: 'shipped',
	};
	const forwardLabel: Record<string, string> = {
		packed: 'Tandai dikemas',
		shipped: 'Tandai dikirim',
		done: 'Tandai selesai',
	};
	const nextHint: Partial<Record<OrderStatus, string>> = {
		pending_payment: 'Tunggu pembayaran — atau tandai dibayar manual setelah memeriksa DOKU.',
		paid: 'Kemas pesanan ini, lalu tandai dikemas.',
		packed: 'Pesan pengiriman sesuai pilihan pembeli, lalu tandai dikirim.',
		shipped: 'Pastikan paket diterima, tagih ongkir, lalu tandai selesai.',
		done: 'Selesai. Riwayat tetap tersimpan.',
		expired: 'Kedaluwarsa — stok sudah dikembalikan sistem.',
		cancelled: 'Dibatalkan. Catat pengembalian bila dana sudah dikembalikan.',
	};

	const phone62 = $derived(
		order.customerPhone.startsWith('0') ? `62${order.customerPhone.slice(1)}` : order.customerPhone,
	);

	function waText(templateKey: string): string {
		const template: string = data.waTemplates[templateKey] ?? '';
		return template
			.replaceAll('{nama}', order.customerName)
			.replaceAll('{kode}', order.code)
			.replaceAll('{tanggal}', formatDateId(order.deliveryDate))
			.replaceAll('{nominal}', formatRupiah(order.shippingActualIdr ?? 0));
	}

	function waLink(templateKey: string): string {
		return `https://wa.me/${phone62}?text=${encodeURIComponent(waText(templateKey))}`;
	}

	const mapsLink = $derived(
		`https://www.google.com/maps?q=${order.lat},${order.lng}`,
	);

	// Ongkir hanya dua keadaan: belum dikonfirmasi / sudah dikonfirmasi.
	const shippingConfirmed = $derived(order.shippingStatus === 'paid');
	// Konfirmasi butuh nominal: tanpa angka, templat WhatsApp akan menyebut
	// "ongkir sebesar Rp0". Server juga menolak, ini hanya pencegahan di UI.
	// Nilai awal mengikuti data yang tersimpan; ketikan admin menimpanya.
	let nominalTyped = $state<string | null>(null);
	const nominalFilled = $derived(
		nominalTyped === null ? order.shippingActualIdr != null : nominalTyped !== '',
	);

	async function copyText(text: string, label: string): Promise<void> {
		try {
			await navigator.clipboard.writeText(text);
			window.dispatchEvent(
				new CustomEvent('kurma:toast', {
					detail: { message: `${label} tersalin.`, tone: 'ok' },
				}),
			);
		} catch {
			window.alert(`${label} gagal disalin — salin manual.`);
		}
	}

	const actionLabel: Record<string, string> = {
		status_changed: 'Status diubah',
		order_cancelled: 'Pesanan dibatalkan',
		manual_paid: 'Ditandai bayar manual',
		shipping_updated: 'Ongkir diperbarui',
		delivery_moved: 'Tanggal kirim dipindah',
		internal_note_saved: 'Catatan internal disimpan',
		refund_noted: 'Pengembalian dana dicatat',
		order_expired: 'Kedaluwarsa (sistem)',
	};
	// Cetak slip pesanan — satu lembar A4 berisi item pesanan, informasi
	// pemesan, dan pengiriman saja.
	let printing = $state(false);
	const kemasanCount = $derived(order.items.reduce((n, it) => n + it.qty, 0));

	async function printSlip(): Promise<void> {
		printing = true;
		const cleanup = (): void => {
			printing = false;
			window.removeEventListener('afterprint', cleanup);
		};
		window.addEventListener('afterprint', cleanup);
		await tick();
		window.print();
		// Jaga-jaga bila peramban tidak memblokir print() dan tidak mengirim afterprint.
		setTimeout(cleanup, 1500);
	}
</script>

<svelte:head>
	<title>Pesanan {order.code} · KURMAPLUS Admin</title>
</svelte:head>

<BackLink href="/admin/pesanan" />

<main class="wrap" class:no-print={printing}>
	<header class="admin-head">
		<h1>Pesanan {order.code}</h1>
		<p class="row-l1 head-meta">
			{#if order.isReseller}
				<span class="badge badge-ok">Reseller B2B</span>
			{/if}
			<StatusBadge status={order.status} />
			<span class="muted">Dibuat {formatDateTimeId(order.createdAt)}</span>
		</p>
		<p class="muted page-sub">Langkah berikut: {nextHint[order.status]}</p>
	</header>

	<div class="btn-row">
		<button class="btn-mini" type="button" onclick={() => void printSlip()}>
			<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6v2H9zm0 4h6v2H9z"/></svg>
			Cetak
		</button>
	</div>

	{#if form?.message}
		<p class="error-box">{form.message}</p>
	{/if}
	{#if form?.doku}
		<p class="info-box">
			Hasil cek DOKU{form.doku.preview ? ' (pratinjau — tanpa kunci DOKU)' : ''}:
			transaksi <strong>{form.doku.transactionStatus}</strong>, pesanan
			<strong>{form.doku.orderStatus ?? '—'}</strong>.
		</p>
	{/if}

	<!-- Item (AD-06) -->
	<div class="surface">
		<h2 class="card-title">Item</h2>
		{#each order.items as item (item.name + item.priceIdr)}
			<div class="row">
				<div class="row-main">
					<div class="row-l1">{item.name}</div>
					<div class="row-l2 tabular">{item.qty} × {formatRupiah(item.priceIdr)}</div>
				</div>
				<div class="row-side tabular">{formatRupiah(item.priceIdr * item.qty)}</div>
			</div>
		{/each}
		<hr class="divider" />
		{#if order.discountIdr > 0}
			<div class="row is-plain-row">
				<div class="row-main">Subtotal</div>
				<div class="row-side tabular">{formatRupiah(order.subtotalIdr)}</div>
			</div>
			<div class="row is-plain-row">
				<div class="row-main">{order.promoLabel ?? 'Promo Pemesan Pertama'}</div>
				<div class="row-side tabular">-{formatRupiah(order.discountIdr)}</div>
			</div>
		{/if}
		<div class="row is-plain-row">
			<div class="row-main"><strong>Total pesanan</strong></div>
			<div class="row-side tabular"><strong>{formatRupiah(order.totalIdr)}</strong></div>
		</div>
		<p class="muted">
			Harga terkunci saat pesanan dibuat. Ongkir dicatat terpisah dan tidak mengubah total (BA-06).
		</p>
	</div>

	<!-- Pembeli & pengiriman (AD-06, AD-08) -->
	<div class="surface">
		<h2 class="card-title">Pembeli &amp; pengiriman</h2>
		<div class="row">
			<div class="row-main">
				<div class="row-l1">{order.customerName} · <span class="tabular">{order.customerPhone}</span></div>
				<div class="row-l2">
					{#if order.email}Email: {order.email}<br />{/if}
					{order.address}, {order.city}<br />
					{#if order.note}Catatan pembeli: {order.note}<br />{/if}
					Tanggal kirim: {formatDateId(order.deliveryDate)} · pengiriman: {order.courier}
				</div>
			</div>
		</div>
		<p class="muted tabular">Titik peta: {order.lat}, {order.lng}</p>
		<div class="btn-row">
			<button class="btn-mini" type="button" onclick={() => copyText(`${order.address}, ${order.city}`, 'Alamat')}>
				<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11z"/></svg>
				Salin alamat
			</button>
			<button class="btn-mini" type="button" onclick={() => copyText(`${order.lat}, ${order.lng}`, 'Koordinat')}>
				Salin koordinat
			</button>
			<a class="btn-mini is-rust" href={mapsLink} target="_blank" rel="noreferrer">
				<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>
				Buka di Google Maps
			</a>
		</div>
	</div>

	<!-- Ongkir (AD-09, BA-06): nominal + konfirmasi, dua hal saja. -->
	<div class="surface">
		<h2 class="card-title">Ongkir</h2>
		<p>
			{#if shippingConfirmed}
				<span class="badge badge-ok">Ongkir dikonfirmasi</span>
			{:else}
				<span class="badge badge-wait">Belum dikonfirmasi</span>
			{/if}
		</p>
		<form method="POST" action="?/ongkir" use:enhance={localEnhance()}>
			<div class="field">
				<label for="nominal">Nominal ongkir dari aplikasi pengiriman</label>
				<input
					id="nominal"
					name="nominal"
					type="text"
					inputmode="numeric"
					value={order.shippingActualIdr ?? ''}
					placeholder="mis. 25000"
					oninput={(event) => (nominalTyped = event.currentTarget.value.replace(/\D/g, ''))}
				/>
				<p class="hint">Tersimpan terpisah, tidak mengubah total pesanan, dan otomatis terisi di templat WhatsApp “Tagih ongkir”.</p>
			</div>
			<div class="btn-row">
				<button
					class="btn-mini is-rust"
					type="submit"
					name="konfirmasi"
					value="1"
					disabled={!nominalFilled}
					title={nominalFilled ? undefined : 'Isi nominal ongkir dulu'}
				>Konfirmasi ongkir</button>
				{#if shippingConfirmed}
					<button class="btn-mini" type="submit" name="batal" value="1">Batalkan konfirmasi</button>
				{/if}
			</div>
			{#if !nominalFilled}
				<p class="hint">Tombol konfirmasi aktif setelah nominal diisi, supaya pesan WhatsApp tidak menyebut Rp0.</p>
			{/if}
		</form>
	</div>

	<!-- WhatsApp (AD-10) -->
	<div class="surface">
		<h2 class="card-title">WhatsApp ke pembeli</h2>
		<p class="muted">
			Templat terisi kode pesanan, nama, dan nominal — dikirim ke {order.customerPhone}.
		</p>
		<div class="btn-row">
			<a class="btn-mini" href={waLink('konfirmasi')} target="_blank" rel="noreferrer">Konfirmasi pesanan</a>
			<a class="btn-mini is-rust" href={waLink('tagih_ongkir')} target="_blank" rel="noreferrer">
				<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.2c-.2.7-1.3 1.3-1.9 1.4-.5.1-1.1.2-3.6-.8-3-1.3-5-4.5-5.2-4.7-.1-.2-1.2-1.6-1.2-3.1 0-1.5.8-2.2 1-2.5.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .7.5l.9 2.2c.1.2.1.4 0 .6l-.4.6-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.4 2.4 1.5.3.1.5.1.7-.1l1-1.1c.2-.2.4-.2.6-.1l2.1 1c.3.1.5.2.5.4.1.1.1.6-.1 1.4z"/></svg>
				Tagih ongkir
			</a>
			<a class="btn-mini" href={waLink('pindah_tanggal')} target="_blank" rel="noreferrer">Pindah tanggal</a>
		</div>
	</div>

	<!-- Pembayaran DOKU (AD-12) -->
	<div class="surface">
		<h2 class="card-title">Pembayaran DOKU</h2>
		<p class="muted tabular">
			Invoice {order.code} · dibayar {order.paidAt ? formatDateTimeId(order.paidAt) : '—'}
			{#if order.manualPaidReason}· manual: {order.manualPaidReason}{/if}
		</p>
		<form method="POST" action="?/cek_doku" use:enhance={adminEnhance()}>
			<div class="btn-row">
				<button class="btn-mini" type="submit">Cek status ke DOKU</button>
			</div>
		</form>
		{#if order.status === 'pending_payment'}
			<form
				method="POST"
				action="?/bayar_manual"
				use:enhance={adminEnhance()}
				onsubmit={(event) => {
					if (!window.confirm('Tandai bayar manual? Pastikan sudah memeriksa dashboard DOKU. Tindakan tercatat di log audit.')) {
						event.preventDefault();
					}
				}}
			>
				<div class="field">
					<label for="alasan-bayar">Alasan penandaan manual (wajib)</label>
					<input id="alasan-bayar" name="reason" type="text" placeholder="mis. transfer diterima, terlihat di dashboard DOKU" required />
				</div>
				<button class="btn-mini is-danger" type="submit">Tandai bayar manual…</button>
			</form>
		{/if}
	</div>

	<!-- Catatan internal (AD-11) -->
	<div class="surface">
		<h2 class="card-title">Catatan internal</h2>
		<form method="POST" action="?/catatan" use:enhance={localEnhance()}>
			<div class="field">
				<label for="catatan" class="visually-hidden">Catatan internal</label>
				<textarea id="catatan" name="note" placeholder="Tulis catatan untuk diri sendiri…">{order.internalNote ?? ''}</textarea>
				<p class="hint">Tidak pernah tampil ke pembeli.</p>
			</div>
			<button class="btn-mini" type="submit">Simpan catatan</button>
		</form>
	</div>

	<!-- Pengembalian dana (BA-04) -->
	{#if order.status === 'cancelled' || order.refundNote}
		<div class="surface">
			<h2 class="card-title">Pengembalian dana</h2>
			{#if order.refundNote}
				<p class="info-box">
					Tercatat {order.refundNotedAt ? formatDateTimeId(order.refundNotedAt) : ''} — {order.refundNote}
				</p>
			{/if}
			<form method="POST" action="?/refund" use:enhance={localEnhance()}>
				<div class="field">
					<label for="catatan-refund">Catatan pengembalian (dilakukan di dashboard DOKU)</label>
					<input id="catatan-refund" name="note" type="text" placeholder="mis. dana dikembalikan via transfer, 20 Nov" required />
				</div>
				<button class="btn-mini" type="submit">Catat pengembalian</button>
			</form>
		</div>
	{/if}

	<!-- Riwayat (AD-06, BA-12) -->
	<div class="section-head">
		<h2>Riwayat</h2>
	</div>
	<div class="surface">
		{#if order.history.length === 0}
			<p class="muted">Belum ada perubahan tercatat untuk pesanan ini.</p>
		{:else}
			<ul class="timeline">
				{#each order.history as entry (entry.id)}
					<li>
						<span class="when">{formatDateTimeId(entry.createdAt)} · {entry.actor === 'sistem' ? 'sistem' : entry.actor}</span>
						{actionLabel[entry.action] ?? entry.action}
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<!-- Aksi berisiko (BA-03, BA-07) -->
	<div class="section-head">
		<h2>Aksi lain</h2>
	</div>
	<div class="surface">
		<form method="POST" action="?/tanggal" use:enhance={localEnhance()}>
			<h2 class="card-title">Pindah tanggal kirim</h2>
			<p class="muted">Untuk Grab/Gojek hanya Sabtu atau Minggu; untuk COD bebas pilih tanggal (BA-07). Pembeli perlu diberi tahu lewat WhatsApp.</p>
			<div class="field">
				<label for="tanggal-baru">Tanggal kirim baru</label>
				<input id="tanggal-baru" name="date" type="date" required />
			</div>
			<div class="field">
				<label for="alasan-tanggal">Catatan pemindahan (wajib)</label>
				<input id="alasan-tanggal" name="note" type="text" placeholder="mis. permintaan pembeli" required />
			</div>
			<button class="btn-mini" type="submit">Pindahkan tanggal</button>
		</form>

		<hr class="divider" />

		{#if order.status === 'paid' || order.status === 'packed'}
			<form
				method="POST"
				action="?/status"
				use:enhance={localEnhance('Status pesanan diperbarui.')}
				onsubmit={(event) => {
					if (!window.confirm(`Batalkan pesanan ${order.code}? Tindakan tercatat di log audit.`)) {
						event.preventDefault();
					}
				}}
			>
				<h2 class="card-title">Batalkan pesanan</h2>
				<p class="muted">Hanya dari status Dibayar atau Dikemas; alasan wajib (BA-03).</p>
				<input type="hidden" name="to" value="cancelled" />
				<div class="field">
					<label for="alasan-batal">Alasan pembatalan</label>
					<input id="alasan-batal" name="reason" type="text" placeholder="mis. pembeli membatalkan lewat WhatsApp" required />
				</div>
				<label class="check-line">
					<input type="checkbox" name="restore_stock" value="1" checked />
					Stok dikembalikan
				</label>
				<button class="btn-mini is-danger" type="submit">Ya, batalkan pesanan</button>
			</form>
		{:else if order.status === 'pending_payment'}
			<p class="muted">
				Pesanan menunggu bayar tidak dibatalkan admin (BA-02) — sistem yang menandai
				kedaluwarsa saat batas waktu lewat.
			</p>
		{:else}
			<p class="muted">
				{order.status === 'shipped'
					? 'Pesanan yang sudah dikirim tidak bisa dibatalkan (BA-05) — komplain dicatat di catatan internal.'
					: 'Status akhir — tidak ada aksi pembatalan.'}
			</p>
		{/if}
	</div>
</main>

{#if printing}
	<div class="print-area">
		<section class="print-sheet">
			<h2 class="print-title">KURMAPLUS — Pesanan {order.code} — {formatDateId(order.deliveryDate)}</h2>
			<p class="print-lede">Tanggal pesanan: {formatDateTimeId(order.createdAt)}</p>
			<div class="surface">
				<h2 class="card-title">Isi pesanan · {order.items.length} jenis · {kemasanCount} kemasan</h2>
				{#each order.items as item}
					<div class="row">
						<div class="row-main">
							<div class="row-l1">{item.name}</div>
							<div class="row-l2 tabular">{item.qty} × {formatRupiah(item.priceIdr)}</div>
						</div>
						<div class="row-side tabular">{formatRupiah(item.priceIdr * item.qty)}</div>
					</div>
				{/each}
				<hr class="divider" />
				<div class="row">
					<div class="row-main"><strong>Total pesanan</strong></div>
					<div class="row-side tabular"><strong>{formatRupiah(order.totalIdr)}</strong></div>
				</div>
				<hr class="divider" />
				<div class="row">
					<div class="row-main">
						<div class="row-l1">Pemesan</div>
						<div class="row-l2 tabular">
							{order.customerName}<br />
							{order.customerPhone}{#if order.email} · {order.email}{/if}
						</div>
					</div>
				</div>
				<hr class="divider" />
				<div class="row">
					<div class="row-main">
						<div class="row-l1">Pengiriman</div>
						<div class="row-l2 tabular">
							{order.address}, {order.city}<br />
							{formatDateId(order.deliveryDate)} · pengiriman {order.courier}
							{#if order.note}<br />Catatan: {order.note}{/if}
						</div>
					</div>
				</div>
			</div>
		</section>
	</div>
{/if}

{#if forward[order.status] ?? backward[order.status]}
	<div class="admin-sticky no-print">
		<div class="wrap sticky-flush">
			{#if forward[order.status]}
				<form
					method="POST"
					action="?/status"
					use:enhance={localEnhance('Status pesanan diperbarui.')}
					onsubmit={(event) => {
						if (!window.confirm(`${forwardLabel[forward[order.status] ?? '']}? Perpindahan status tercatat di log audit.`)) {
							event.preventDefault();
						}
					}}
				>
					<input type="hidden" name="to" value={forward[order.status]} />
					<button class="btn" type="submit">
						<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>
						{forwardLabel[forward[order.status] ?? '']}
					</button>
				</form>
			{/if}
			{#if backward[order.status]}
				<form
					method="POST"
					action="?/status"
					use:enhance={localEnhance('Status pesanan diperbarui.')}
					onsubmit={(event) => {
						const reason = window.prompt('Koreksi mundur satu langkah — alasan (wajib):');
						if (reason === null || reason.trim() === '') {
							event.preventDefault();
							return;
						}
						const hidden = document.createElement('input');
						hidden.type = 'hidden';
						hidden.name = 'reason';
						hidden.value = reason;
						event.currentTarget.appendChild(hidden);
					}}
				>
					<input type="hidden" name="to" value={backward[order.status]} />
					<button class="btn btn-secondary mt-s" type="submit">Koreksi mundur satu langkah…</button>
				</form>
			{/if}
			<p class="sticky-hint">Perpindahan status tercatat di log audit</p>
		</div>
	</div>
{/if}

<div class="page-foot-space"></div>
