<script lang="ts">
	import { onMount } from 'svelte';
	import PageFooter from '#lib/components/PageFooter.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { clearInvalid, handleInvalid } from '#lib/validation';

	let { form }: { form?: { message?: string } } = $props();

	let codeValue = $state('');

	// Pintasan data demo — hanya tampil di server dev (tidak ikut build produksi).
	const DEMO_TRACKING = [
		'DEMO2233',
		'DEMO4455',
		'DEMO6677',
		'DEMO8822',
		'DEMO3344',
		'DEMO7788',
		'DEMO5599'
	];

	onMount(() => {
		const params = new URLSearchParams(window.location.search);
		const prefill = (params.get('kode') ?? params.get('code') ?? '')
			.trim()
			.toUpperCase()
			.replace(/[^A-Z0-9]/g, '')
			.slice(0, 8);
		if (prefill) codeValue = prefill;
	});

	function fillDemo(code: string): void {
		codeValue = code;
	}
</script>

<svelte:head>
	<title>Lacak pesanan — KURMAPLUS</title>
	<meta name="robots" content="noindex, nofollow" />
	<meta name="description" content="Cek status pesanan dengan kode pesanan atau No. invoice Anda." />
</svelte:head>

<PageHeader />

<main class="wrap">
	<h1>Lacak pesanan</h1>
	<p class="muted">
		Masukkan kode pesanan / No. invoice (8 karakter) yang dikirim ke email Anda.
	</p>

	{#if form?.message}
		<div class="error-box" role="alert">{form.message}</div>
	{/if}

	<form method="POST" oninvalidcapture={handleInvalid} oninputcapture={clearInvalid}>
		<div class="field">
			<label for="code">Kode pesanan / No. invoice <span class="required-mark">*</span></label>
			<input
				id="code"
				name="code"
				type="text"
				required
				minlength="8"
				maxlength="8"
				autocomplete="off"
				placeholder="mis. DEMO2233"
				data-validation-message="Kode pesanan terdiri dari 8 karakter (huruf besar dan angka 2-9)."
				bind:value={codeValue}
				oninput={(event) => {
					event.currentTarget.value = event.currentTarget.value
						.toUpperCase()
						.replace(/[^A-Z0-9]/g, '');
				}}
			/>
		</div>
		<button type="submit" class="btn">Lihat status pesanan</button>
	</form>

	{#if import.meta.env.DEV}
		<div class="demo-fill">
			<p class="muted">Data demo — ketuk untuk mengisi otomatis:</p>
			<div class="demo-chips">
				{#each DEMO_TRACKING as code (code)}
					<button type="button" class="demo-chip" onclick={() => fillDemo(code)}>
						{code}
					</button>
				{/each}
			</div>
		</div>
	{/if}
</main>

<PageFooter />

<style>
	h1 {
		font-size: 1.5rem;
		margin-bottom: 0.375rem;
	}

	form {
		margin-top: 1.5rem;
		display: grid;
		gap: 1rem;
	}

	.demo-fill {
		margin-top: 2rem;
		padding-top: 1.25rem;
		border-top: 1px dashed var(--sand);
	}

	.demo-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}

	.demo-chip {
		padding: 0.375rem 0.625rem;
		border: 1px solid var(--sand);
		border-radius: var(--radius-s);
		background: var(--card);
		color: var(--ink);
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.8125rem;
		cursor: pointer;
	}

	.demo-chip:hover {
		border-color: var(--ink);
	}
</style>
