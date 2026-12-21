<script lang="ts">
	// Dialog persetujuan ongkir sebelum checkout (Escape = batal/kembali, wajib use:focusDialog untuk aria-modal).
	import { focusDialog } from '#lib/focus-dialog';

	let { terbuka, onlanjut, onkembali }: {
		terbuka: boolean;
		onlanjut: () => void;
		onkembali: () => void;
	} = $props();

	// Kunci gulir latar selama dialog terbuka, pulihkan nilai sebelumnya.
	$effect(() => {
		if (!terbuka) return;
		const sebelumnya = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			document.body.style.overflow = sebelumnya;
		};
	});

	// Pengumuman ke pembaca layar dilakukan peramban saat fokus masuk ke dialog
	// bertanda aria-modal (dipindahkan focusDialog) — tidak perlu kode tambahan.
</script>

{#if terbuka}
	<div
		class="modal-backdrop"
		role="dialog"
		aria-modal="true"
		aria-labelledby="persetujuan-ongkir-judul"
		aria-describedby="persetujuan-ongkir-isi"
		tabindex="-1"
		use:focusDialog
		onclick={onkembali}
		onkeydown={(event) => event.key === 'Escape' && onkembali()}
	>
		<div
			class="modal-kotak"
			role="presentation"
			onclick={(event) => event.stopPropagation()}
		>
			<img
				class="modal-gambar"
				src="/images/kurir-ongkir.webp?v=2"
				alt="Ilustrasi kurir mengantar pesanan kurma di jalanan Jakarta"
				width="440"
				height="248"
				decoding="async"
			/>

			<h2 id="persetujuan-ongkir-judul">Ongkir dibayar ke kurir</h2>

			<div id="persetujuan-ongkir-isi" class="modal-isi">
				<p>
					Untuk pengiriman <strong>Grab atau Gojek</strong> (maupun COD), ongkir <strong>tidak termasuk</strong> total
					di halaman bayar.
				</p>
				<p>
					Ongkir ditanggung Anda dan <strong>dibayar langsung ke kurir</strong> saat barang sampai.
				</p>
			</div>

			<div class="modal-aksi">
				<button type="button" class="btn btn-secondary" onclick={onkembali}>Belum, kembali</button>
				<button type="button" class="btn" onclick={onlanjut}>Ya, saya setuju</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 90;
		background: rgba(36, 23, 16, 0.55);
		background: color-mix(in srgb, var(--ink) 55%, transparent);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1.25rem;
		animation: ongkir-fade-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.modal-kotak {
		width: 100%;
		max-width: 22rem;
		max-height: calc(100vh - 2.5rem);
		max-height: calc(100dvh - 2.5rem);
		overflow-y: auto;
		background: var(--card);
		border-radius: var(--radius-m);
		padding: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
		transform-origin: bottom center;
		animation: ongkir-rise-in 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	@keyframes ongkir-fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes ongkir-rise-in {
		from {
			opacity: 0;
			transform: translateY(12px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.modal-backdrop,
		.modal-kotak {
			animation: none;
		}
	}

	/* Animasi kurir bergaya ilustrasi halaman utama KURMAPLUS. */
	.modal-gambar {
		width: 100%;
		height: auto;
		aspect-ratio: 440 / 248;
		object-fit: cover;
		border-radius: var(--radius-s);
		border: 1px solid var(--sand);
		background: var(--sand);
	}

	.modal-kotak h2 {
		margin: 0;
		font-size: 1.125rem;
		line-height: 1.3;
	}

	.modal-isi {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.modal-isi p {
		margin: 0;
		font-size: 0.9375rem;
		color: var(--redup);
	}

	.modal-isi strong {
		color: var(--ink);
	}

	.modal-aksi {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.625rem;
		margin-top: 0.25rem;
	}

	/* Di layar sempit dua tombol bersebelahan memaksa teks terpotong.
	   Tumpuk vertikal, tombol setuju di bawah (ibu jari lebih mudah). */
	@media (max-width: 360px) {
		.modal-aksi {
			grid-template-columns: 1fr;
		}
	}
</style>
