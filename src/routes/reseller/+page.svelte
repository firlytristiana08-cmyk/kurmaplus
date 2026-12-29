<script lang="ts">
	import { goto } from '$app/navigation';
	import BackLink from '#lib/components/BackLink.svelte';
	import { formatRupiah } from '#lib/format';

	let { data } = $props();

	let email = $state('');
	let otp = $state('');
	let step = $state<'email' | 'otp'>('email');
	let busy = $state(false);
	let errorMsg = $state('');
	let previewCode = $state('');

	async function requestOtp(e: SubmitEvent) {
		e.preventDefault();
		errorMsg = '';
		busy = true;
		try {
			const res = await fetch('/api/otp/request', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ email: email.trim(), resellerOnly: true })
			});
			const body = (await res.json()) as {
				ok?: boolean;
				message?: string;
				previewCode?: string;
			};
			if (!res.ok || !body.ok) {
				errorMsg = body.message || 'Gagal mengirim kode OTP.';
				return;
			}
			previewCode = body.previewCode || '';
			step = 'otp';
		} catch {
			errorMsg = 'Koneksi terputus. Coba ulangi sebentar.';
		} finally {
			busy = false;
		}
	}

	async function verifyOtp(e: SubmitEvent) {
		e.preventDefault();
		errorMsg = '';
		busy = true;
		try {
			const res = await fetch('/api/otp/verify', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ email: email.trim(), otp: otp.trim() })
			});
			const body = (await res.json()) as { ok?: boolean; message?: string };
			if (!res.ok || !body.ok) {
				errorMsg = body.message || 'Kode OTP tidak cocok.';
				return;
			}
			await goto('/katalog', { invalidateAll: true });
		} catch {
			errorMsg = 'Koneksi terputus. Coba ulangi sebentar.';
		} finally {
			busy = false;
		}
	}

	async function logoutReseller() {
		busy = true;
		try {
			await fetch('/api/otp/session', { method: 'DELETE' });
			window.location.reload();
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Portal Reseller B2B · KURMAPLUS</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<BackLink href="/katalog" />

<main class="res-wrap">
	<section class="res-card">
		<span class="res-pill">Mitra Reseller B2B</span>
		<h1>Masuk Mode Reseller</h1>

		{#if data.reseller}
			<p class="res-desc">
				Anda sedang masuk sebagai <strong>{data.reseller.name}</strong> ({data.reseller.email}).
				Seluruh katalog dan checkout otomatis memakai <strong>Harga Reseller B2B</strong>.
			</p>
			{#if data.minSubtotalIdr > 0}
				<p class="res-note">
					Minimal belanja reseller: <strong>{formatRupiah(data.minSubtotalIdr)}</strong> (tanpa voucher
					promo retail).
				</p>
			{/if}
			<div class="res-actions">
				<a class="res-btn-primary" href="/katalog">Buka Katalog Reseller →</a>
				<button class="res-btn-ghost" type="button" disabled={busy} onclick={logoutReseller}>
					Keluar Mode Reseller
				</button>
			</div>
		{:else if step === 'email'}
			<p class="res-desc">
				Masukkan email mitra yang sudah terdaftar di KURMAPLUS. Kami akan mengirim kode OTP 6 digit
				untuk mengaktifkan harga khusus reseller.
			</p>
			{#if data.minSubtotalIdr > 0}
				<p class="res-note">
					Ketentuan B2B: minimal belanja <strong>{formatRupiah(data.minSubtotalIdr)}</strong>, tidak
					digabung dengan voucher promo retail.
				</p>
			{/if}
			{#if errorMsg}
				<p class="res-err" role="alert">{errorMsg}</p>
			{/if}
			<form class="res-form" onsubmit={requestOtp}>
				<label for="reseller-email">Email mitra terdaftar</label>
				<input
					id="reseller-email"
					type="email"
					bind:value={email}
					placeholder="mitra@email.com"
					autocomplete="email"
					required
				/>
				<button class="res-btn-primary" type="submit" disabled={busy || !email.trim()}>
					{busy ? 'Mengirim OTP…' : 'Kirim Kode OTP'}
				</button>
			</form>
			<p class="res-foot">
				Belum terdaftar jadi mitra?
				<a
					href={`https://wa.me/${data.shopWhatsapp}?text=${encodeURIComponent('Halo KURMAPLUS, saya tertarik mendaftar sebagai mitra Reseller B2B.')}`}
					target="_blank"
					rel="noopener noreferrer"
				>
					Daftar via WhatsApp
				</a>
			</p>
		{:else}
			<p class="res-desc">
				Masukkan 6 digit kode OTP yang kami kirim ke <strong>{email}</strong>.
			</p>
			{#if previewCode}
				<p class="res-note">Mode pratinjau lokal — kode OTP: <strong>{previewCode}</strong></p>
			{/if}
			{#if errorMsg}
				<p class="res-err" role="alert">{errorMsg}</p>
			{/if}
			<form class="res-form" onsubmit={verifyOtp}>
				<label for="reseller-otp">Kode OTP (6 digit)</label>
				<input
					id="reseller-otp"
					type="text"
					inputmode="numeric"
					maxlength="6"
					bind:value={otp}
					placeholder="000000"
					autocomplete="one-time-code"
					required
				/>
				<button class="res-btn-primary" type="submit" disabled={busy || otp.trim().length < 6}>
					{busy ? 'Memverifikasi…' : 'Verifikasi & Aktifkan Harga Reseller'}
				</button>
				<button
					class="res-btn-ghost"
					type="button"
					disabled={busy}
					onclick={() => {
						step = 'email';
						otp = '';
						errorMsg = '';
					}}
				>
					Ganti email
				</button>
			</form>
		{/if}
	</section>
</main>

<style>
	.res-wrap {
		max-width: 30rem;
		margin: 1.25rem auto 4rem;
		padding: 0 1rem;
	}
	.res-card {
		background: var(--card);
		border: 1.5px solid var(--sand);
		border-radius: var(--radius-l);
		padding: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		box-shadow: 0 10px 28px rgba(36, 23, 16, 0.08);
	}
	.res-pill {
		align-self: flex-start;
		background: rgba(74, 90, 43, 0.12);
		color: var(--olive);
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		padding: 0.3rem 0.75rem;
		border-radius: 999px;
	}
	h1 {
		margin: 0;
		font-size: 1.45rem;
		line-height: 1.2;
		color: var(--ink);
	}
	.res-desc {
		margin: 0;
		font-size: 0.9375rem;
		line-height: 1.55;
		color: var(--muted);
	}
	.res-note {
		margin: 0;
		padding: 0.75rem 0.9rem;
		border-radius: var(--radius-m);
		background: var(--paper);
		border: 1px dashed var(--sand);
		font-size: 0.85rem;
		color: var(--ink);
	}
	.res-err {
		margin: 0;
		padding: 0.75rem 0.9rem;
		border-radius: var(--radius-m);
		background: #fbeae5;
		color: var(--rust);
		font-size: 0.875rem;
		font-weight: 600;
	}
	.res-form {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	.res-form label {
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--ink);
	}
	.res-form input {
		width: 100%;
		min-height: 46px;
		padding: 0.65rem 0.9rem;
		border-radius: var(--radius-m);
		border: 1.5px solid var(--sand);
		background: var(--paper);
		font-family: inherit;
		font-size: 1rem;
		color: var(--ink);
	}
	.res-form input:focus {
		outline: none;
		border-color: var(--olive);
		background: var(--card);
	}
	.res-actions {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		margin-top: 0.25rem;
	}
	.res-btn-primary {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 48px;
		padding: 0.75rem 1.25rem;
		border: none;
		border-radius: var(--radius-m);
		background: var(--olive);
		color: var(--card);
		font-family: inherit;
		font-size: 0.95rem;
		font-weight: 700;
		text-decoration: none;
		cursor: pointer;
	}
	.res-btn-primary:disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}
	.res-btn-ghost {
		min-height: 44px;
		padding: 0.6rem 1rem;
		border: 1.5px solid var(--sand);
		border-radius: var(--radius-m);
		background: transparent;
		color: var(--ink);
		font-family: inherit;
		font-size: 0.875rem;
		font-weight: 600;
		cursor: pointer;
	}
	.res-foot {
		margin: 0.25rem 0 0;
		font-size: 0.85rem;
		color: var(--muted);
		text-align: center;
	}
	.res-foot a {
		color: var(--rust);
		font-weight: 700;
	}
</style>
