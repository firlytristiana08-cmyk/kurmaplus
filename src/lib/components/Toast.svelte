<script lang="ts">
	// Notifikasi singkat di TENGAH layar.
	//
	// Memakai event `kurma:toast` yang sama dengan panel admin, supaya hanya ada
	// satu cara memunculkan notifikasi di seluruh aplikasi. Bedanya dengan versi
	// admin: komponen ini dipakai di halaman pembeli (katalog), jadi gayanya
	// mengikuti tema toko, bukan tema admin.
	//
	// Posisi tengah, bukan pojok: tombol keranjang dan tombol "+" pada card bisa
	// berada persis di pojok kanan bawah, sehingga notifikasi di pojok akan
	// menutupi tombol yang barusan ditekan — pembeli lalu mengira tekanannya
	// tidak terdaftar.
	import { onMount } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, scale } from 'svelte/transition';

	let pesan = $state('');
	let nada = $state<'ok' | 'error'>('ok');
	let timer: ReturnType<typeof setTimeout> | undefined;

	onMount(() => {
		const onToast = (event: Event) => {
			const detail = (event as CustomEvent<{ message?: unknown; tone?: unknown }>).detail;
			if (!detail || typeof detail.message !== 'string') return;
			pesan = detail.message;
			nada = detail.tone === 'error' ? 'error' : 'ok';
			clearTimeout(timer);
			// Pembeli sedang memegang ponsel dan mungkin menggeser; beri waktu
			// cukup untuk membaca tanpa menghalangi langkah berikutnya.
			timer = setTimeout(() => (pesan = ''), nada === 'error' ? 4000 : 2200);
		};
		window.addEventListener('kurma:toast', onToast);
		return () => {
			window.removeEventListener('kurma:toast', onToast);
			clearTimeout(timer);
		};
	});
</script>

{#if pesan}
	<div
		class="toast-wrap"
		role="status"
		aria-live="polite"
		in:scale={{ duration: 220, start: 0.94, easing: cubicOut }}
		out:fade={{ duration: 180, easing: cubicOut }}
	>
		<p class="toast" class:error={nada === 'error'}>
			{#if nada === 'ok'}
				<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
					<path
						d="M20 6 9 17l-5-5"
						stroke="currentColor"
						stroke-width="2.5"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				</svg>
			{/if}
			{pesan}
		</p>
	</div>
{/if}

<style>
	.toast-wrap {
		position: fixed;
		inset: 0;
		display: grid;
		place-items: center;
		/* Tidak menghalangi klik: notifikasi bersifat informasi, bukan modal. */
		pointer-events: none;
		z-index: 60;
		padding: 1rem;
	}

	.toast {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0;
		padding: 0.75rem 1.25rem;
		border-radius: 999px;
		background: var(--ink);
		color: #fff;
		font-size: 0.9375rem;
		font-weight: 600;
		box-shadow: 0 8px 28px rgb(36 23 16 / 0.28);
		max-width: min(20rem, 100%);
		text-align: center;
	}

	.toast.error {
		background: var(--brick);
	}

	/* Hormati preferensi pembaca yang memilih animasi minimal. */
	@media (prefers-reduced-motion: reduce) {
		.toast {
			transition: none;
		}
	}
</style>
