<script module lang="ts">
	let hasInternalHistory = false;

	export function recordInternalNavigation(): void {
		hasInternalHistory = true;
	}
</script>

<script lang="ts">
	// Tombol teks "Kembali" dengan ikon di awal, berada di luar navbar.
	// `href` = tujuan cadangan bila tidak ada riwayat peramban (mis. halaman anak admin).
	let { href = '/', fixed = false }: { href?: string; fixed?: boolean } = $props();

	function canGoBackSafely(): boolean {
		if (window.history.length <= 1) return false;
		if (hasInternalHistory) return true;
		try {
			return (
				document.referrer !== '' &&
				new URL(document.referrer).origin === window.location.origin
			);
		} catch {
			return false;
		}
	}

	function goBack(event: MouseEvent): void {
		// fixed: selalu ke href (mis. halaman rangkuman pesanan → beranda),
		// jangan kembali ke halaman bayar/form checkout lewat riwayat.
		if (!fixed && canGoBackSafely()) {
			event.preventDefault();
			window.history.back();
		}
	}
</script>

<div class="back-bar">
	<a class="back-link" {href} onclick={goBack}>
		<svg
			width="20"
			height="20"
			viewBox="0 0 24 24"
			fill="currentColor"
			aria-hidden="true"
			focusable="false"
		>
			<path
				d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"
			/>
		</svg>
		Kembali
	</a>
</div>

<style>
	.back-bar {
		max-width: min(var(--admin-w, 430px), 100%);
		margin: 0 auto;
		padding: 10px 16px 0;
	}

	.back-link {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		min-height: 48px;
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 700;
		text-decoration: none;
		transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.back-link:active {
		transform: scale(0.96);
	}

	.back-link:hover {
		text-decoration: underline;
	}

	svg {
		display: block;
		flex: none;
	}
</style>
