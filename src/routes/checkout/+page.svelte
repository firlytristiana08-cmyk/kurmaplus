<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { formatRupiah, formatWeight } from '#lib/format';
	import {
		backupCart,
		CHECKOUT_DRAFT_KEY,
		CHECKOUT_SUBMITTED_KEY,
		commitPurchased,
		cart,
		readDirectBuy,
		restoreCartBackup,
		type CartItem
	} from '#lib/cart.svelte';
	import PageFooter from '#lib/components/PageFooter.svelte';
	import { stickyBar } from '#lib/sticky-bar';
	import DeliveryCalendar from '#lib/components/DeliveryCalendar.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import ProsesLoader from '#lib/components/ProsesLoader.svelte';
	import { clearInvalid, handleInvalid } from '#lib/validation';
	import type { CheckoutData } from './+page.server';

	let { data, form }: { data: CheckoutData; form?: { message?: string; code?: string } } = $props();

	let nameValue = $state('');
	let phoneValue = $state('');
	let emailValue = $state('');
	let addressValue = $state('');
	let cityValue = $state('');
	let noteValue = $state('');
	let courierValue = $state('Grab');
	let dateValue = $state('');
	const activeDeliveryDates = $derived(courierValue === 'COD' ? data.codDates : data.weekendDates);
	let latValue = $state('');
	let lngValue = $state('');
	let loading = $state(false);
	let pinSet = $state(false);
	let mapMessage = $state('');
	let locating = $state(false);
	let geocoding = $state(false);
	let autoFilledAddress = $state(false);
	let autoFilledCity = $state(false);
	let geocodeSeq = 0;
	let geocodeAbort: AbortController | null = null;
	let formNotice = $state('');
	let justSubmitted = $state(false);
	// Kategori form (dropdown): kontak dibuka otomatis bila belum lengkap.
	let kontakOpen = $state(true);
	let lokasiOpen = $state(false);
	// Item checkout: daftar "beli langsung" bila ada, selain itu isi keranjang.
	let directBuy = $state<CartItem[] | null | undefined>(undefined);

	$effect(() => {
		cart.hydrate();
		// Mode beli langsung hanya berlaku bila dibuka lewat tombol "Beli
		// langsung" (?beli=1) — tanpa parameter, checkout memakai keranjang.
		directBuy = data.directMode ? readDirectBuy() : null;
	});

	$effect(() => {
		// Pesanan gagal dibuat: kembalikan keranjang seperti sebelum dikirim.
		// Bila pesanan sudah ada (form.code terisi, mis. halaman bayar DOKU yang
		// gagal dibuka), jangan dipulihkan — barang sudah tercatat terbeli.
		if (form?.message && !form.code) {
			restoreCartBackup();
			// Kategori yang belum lengkap dibuka supaya langsung terlihat.
			untrack(() => {
				if (!kontakLengkap) kontakOpen = true;
				if (!lokasiLengkap) lokasiOpen = true;
			});
		}
	});

	$effect(() => {
		const valid = activeDeliveryDates.some((option) => option.date === dateValue && !option.isFull);
		if (dateValue && !valid) {
			dateValue = '';
			saveDraft();
		}
	});

	function selectDeliveryDate(date: string): void {
		dateValue = date;
		formNotice = '';
		saveDraft();
	}

	const rows = $derived.by(() => {
		const found: {
			productId: number;
			name: string;
			weightGrams: number;
			priceIdr: number;
			qty: number;
			stock: number;
		}[] = [];
		for (const item of data.directMode ? (directBuy ?? []) : cart.items) {
			const product = data.products.find((candidate) => candidate.id === item.productId);
			if (product) {
				found.push({
					productId: item.productId,
					name: product.name,
					weightGrams: product.weightGrams,
					priceIdr: product.priceIdr,
					qty: item.qty,
					stock: product.stock
				});
			}
		}
		return found;
	});

	const subtotal = $derived(rows.reduce((sum, row) => sum + row.priceIdr * row.qty, 0));
	const itemsJson = $derived(JSON.stringify(rows.map((row) => ({ productId: row.productId, qty: row.qty }))));

	const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
	// Status kategori: terisi lengkap DAN formatnya benar (aturan server diikuti).
	const kontakLengkap = $derived(
		nameValue.trim().length >= 2 &&
			nameValue.trim().length <= 80 &&
			phoneValue.trim().length >= 8 &&
			EMAIL_RE.test(emailValue.trim())
	);
	const lokasiLengkap = $derived(
		addressValue.trim().length >= 5 && addressValue.trim().length <= 200 && pinSet
	);

	// Isian form yang tersimpan di riwayat peramban (opsi A): kembali ke halaman
	// ini mengisi ulang field. Batas 24 jam untuk data basi; setelah pesanan
	// sukses dikirim, isian lama dibersihkan dan tidak dipulihkan lagi.
	type CheckoutDraft = {
		name: string;
		phone: string;
		email: string;
		address: string;
		city: string;
		note: string;
		courier: string;
		date: string;
		lat: string;
		lng: string;
		pin: boolean;
		savedAt: number;
	};

	const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
	const SUBMITTED_KEY = CHECKOUT_SUBMITTED_KEY;
	const DRAFT_KEY = CHECKOUT_DRAFT_KEY;

	function draftOf(): CheckoutDraft {
		return {
			name: nameValue,
			phone: phoneValue,
			email: emailValue,
			address: addressValue,
			city: cityValue,
			note: noteValue,
			courier: courierValue,
			date: dateValue,
			lat: latValue,
			lng: lngValue,
			pin: pinSet,
			savedAt: Date.now()
		};
	}

	function applyDraft(draft: CheckoutDraft): boolean {
		if (Date.now() - draft.savedAt > DRAFT_TTL_MS) return false;
		nameValue = draft.name;
		phoneValue = draft.phone;
		emailValue = draft.email;
		addressValue = draft.address;
		cityValue = draft.city || '';
		noteValue = draft.note;
		courierValue = ['COD', 'Grab', 'Gojek'].includes(draft.courier) ? draft.courier : 'Grab';
		const validDates = courierValue === 'COD' ? data.codDates : data.weekendDates;
		dateValue = validDates.some((option) => option.date === draft.date && !option.isFull)
			? draft.date
			: '';
		latValue = draft.lat;
		lngValue = draft.lng;
		pinSet = draft.pin && Boolean(draft.lat && draft.lng);
		return true;
	}

	// Simpanan isian di penyimpanan tab: bertahan saat pindah halaman, refresh,
	// dan kembali dengan cara apa pun — tombol back/forward maupun tombol/link.
	function saveDraft(): void {
		try {
			sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draftOf()));
		} catch {
			/* penyimpanan penuh/di-block — abaikan */
		}
	}

	function clearDraft(): void {
		try {
			sessionStorage.removeItem(DRAFT_KEY);
			sessionStorage.removeItem(SUBMITTED_KEY);
		} catch {
			/* abaikan */
		}
	}

	function restoreDraft(): void {
		const raw = sessionStorage.getItem(DRAFT_KEY);
		if (!raw) return;
		try {
			if (applyDraft(JSON.parse(raw) as CheckoutDraft)) {
				saveDraft(); // isian dipakai lagi — perpanjang masa simpan 24 jam
			} else {
				clearDraft(); // lewat 24 jam — data basi dibuang
			}
		} catch {
			clearDraft();
		}
	}

	// Isian tersimpan dipasang kembali apa pun cara pengguna kembali ke
	// halaman ini (back/forward, tombol/link, atau refresh), kecuali tepat
	// setelah pesanan sukses dikirim — di situ form dimulai kosong.
	if (typeof window !== 'undefined') {
		// svelte-ignore state_referenced_locally -- cukup nilai awal: form dari server
		if (form?.message && !form.code) {
			// Submit ditolak server: isian yang barusan dikirim dipasang kembali.
			sessionStorage.removeItem(SUBMITTED_KEY);
			restoreDraft();
		} else if (sessionStorage.getItem(SUBMITTED_KEY)) {
			justSubmitted = true;
			clearDraft();
		} else {
			restoreDraft();
		}
		untrack(() => {
			if (kontakLengkap) {
				kontakOpen = false;
				if (!lokasiLengkap) {
					lokasiOpen = true;
				}
			}
		});
	}

	function onInputCapture(event: Event): void {
		clearInvalid(event);
		if (event.target instanceof HTMLElement) {
			if (event.target.id === 'address') autoFilledAddress = false;
			if (event.target.id === 'city') autoFilledCity = false;
		}
		formNotice = '';
		saveDraft();
	}

	async function reverseGeocode(lat: number, lng: number): Promise<void> {
		geocodeAbort?.abort();
		const controller = new AbortController();
		geocodeAbort = controller;
		const seq = ++geocodeSeq;
		geocoding = true;
		try {
			const res = await fetch(
				`/api/geocode?lat=${encodeURIComponent(lat.toFixed(6))}&lng=${encodeURIComponent(lng.toFixed(6))}`,
				{ signal: controller.signal }
			);
			if (!res.ok || seq !== geocodeSeq) return;
			const payload = (await res.json()) as { address?: string; city?: string };
			if (seq !== geocodeSeq) return;
			if (payload.address && (addressValue.trim() === '' || autoFilledAddress)) {
				addressValue = payload.address;
				autoFilledAddress = true;
			}
			if (payload.city && data.cities.includes(payload.city) && (cityValue === '' || autoFilledCity)) {
				cityValue = payload.city;
				autoFilledCity = true;
			}
			saveDraft();
		} catch {
			/* abaikan jika dibatalkan atau jaringan offline */
		} finally {
			if (seq === geocodeSeq) {
				geocoding = false;
			}
		}
	}

	function handleSubmit(event: SubmitEvent): void {
		if (loading) {
			event.preventDefault();
			return;
		}
		if (!pinSet) {
			event.preventDefault();
			lokasiOpen = true;
			mapMessage = 'Pasang titik tujuan di peta dulu — ketuk peta atau pakai tombol Lokasi saya.';
			return;
		}
		if (!kontakLengkap || !lokasiLengkap) {
			event.preventDefault();
			if (!kontakLengkap) kontakOpen = true;
			if (!lokasiLengkap) lokasiOpen = true;
			formNotice = 'Lengkapi isian yang bertanda "Belum" sebelum melanjutkan.';
			return;
		}
		if (!dateValue) {
			event.preventDefault();
			formNotice = 'Pilih tanggal kirim di kalender sebelum melanjutkan.';
			document.getElementById('tanggal-heading')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
			return;
		}
		// Pesanan akan dibuat: item yang dibeli keluar dari keranjang (cegah
		// terbeli dua kali). Mode "Beli langsung" (?beli=1) tidak menyentuh
		// isi keranjang yang sudah ada.
		if (!data.directMode) {
			backupCart(cart.items);
			commitPurchased(rows.map((row) => ({ productId: row.productId, qty: row.qty })));
		}
		// Catat isian terakhir untuk pemulihan bila submit gagal di server, dan
		// tandai bahwa pesanan sudah dikirim agar isian lama tidak dipulihkan.
		saveDraft();
		try {
			sessionStorage.setItem(SUBMITTED_KEY, '1');
		} catch {
			/* penyimpanan penuh/di-block — abaikan */
		}
		// Formulir dikirim (navigasi penuh): tampilkan overlay proses pembayaran.
		loading = true;
	}

	// Peta dibuat saat kontainernya muncul — kategori "Lokasi pengiriman" yang
	// default tertutup menahan kontainer keluar dari DOM — dan dibongkar lagi
	// saat kategori ditutup, supaya selalu segar setiap kali dibuka.
	function mapSetup(node: HTMLElement): { destroy: () => void } {
		let cleanup = (): void => {};
		void (async () => {
			const leaflet = await import('leaflet');
			await import('leaflet/dist/leaflet.css');
			if (!node.isConnected) {
				return;
			}
			const map = leaflet.map(node).setView([-6.2, 106.85], 11);
			leaflet
				.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
					attribution:
						'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
				})
				.addTo(map);
			const resizeObserver = new ResizeObserver(() => {
				map.invalidateSize();
			});
			resizeObserver.observe(node);
			requestAnimationFrame(() => map.invalidateSize());
			const sizeTimer = setTimeout(() => map.invalidateSize(), 180);
			// Ikon pin kustom (SVG inline). Ikon bawaan Leaflet memakai berkas PNG
			// yang kerap gagal dimuat setelah proses build, dan warnanya biru di
			// luar identitas toko. Pin terisi warna bata dengan titik putih dan
			// garis tinta cokelat — konsisten dengan tombol dan kartu KURMAPLUS.
			const pinSvg =
				'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 46" width="34" height="46">' +
				'<path d="M17 2C9.3 2 3 8.3 3 16c0 10.6 14 28 14 28s14-17.4 14-28c0-7.7-6.3-14-14-14z" fill="#AB3710" stroke="#241710" stroke-width="2" stroke-linejoin="round"/>' +
				'<circle cx="17" cy="16" r="5" fill="#FFFFFF"/></svg>';
			const pinIcon = leaflet.icon({
				iconUrl: `data:image/svg+xml,${encodeURIComponent(pinSvg)}`,
				iconSize: [34, 46],
				iconAnchor: [17, 45]
			});

			let marker: import('leaflet').Marker | null = null;

			const placePin = (lat: number, lng: number, shouldGeocode = true): void => {
				if (marker) {
					marker.setLatLng([lat, lng]);
				} else {
					marker = leaflet.marker([lat, lng], { draggable: true, icon: pinIcon }).addTo(map);
					marker.on('dragend', () => {
						const position = marker?.getLatLng();
						if (position) {
							latValue = position.lat.toFixed(6);
							lngValue = position.lng.toFixed(6);
							pinSet = true;
							mapMessage = '';
							saveDraft();
							void reverseGeocode(position.lat, position.lng);
						}
					});
				}
				latValue = lat.toFixed(6);
				lngValue = lng.toFixed(6);
				pinSet = true;
				mapMessage = '';
				saveDraft();
				if (shouldGeocode) {
					void reverseGeocode(lat, lng);
				}
			};

			map.on('click', (event: import('leaflet').LeafletMouseEvent) => {
				placePin(event.latlng.lat, event.latlng.lng, true);
			});

			// Pin dari isian yang tersimpan (kembali dari riwayat/gagal submit).
			if (pinSet && latValue && lngValue) {
				placePin(Number(latValue), Number(lngValue), false);
				map.setView([Number(latValue), Number(lngValue)], 14);
			}

			const locateButton = document.getElementById('tombol-lokasi');
			const onLocate = (): void => {
				if (locating) return;
				if (!('geolocation' in navigator)) {
					mapMessage =
						'Peramban tidak mendukung lokasi otomatis. Ketuk peta untuk memasang pin secara manual.';
					return;
				}
				locating = true;
				mapMessage = '';
				navigator.geolocation.getCurrentPosition(
					(position) => {
						locating = false;
						placePin(position.coords.latitude, position.coords.longitude, true);
						map.setView([position.coords.latitude, position.coords.longitude], 15);
					},
					(err) => {
						locating = false;
						if (err.code === err.PERMISSION_DENIED) {
							mapMessage =
								'Izin lokasi ditolak peramban. Izinkan akses lokasi atau ketuk peta secara manual.';
						} else if (err.code === err.TIMEOUT) {
							mapMessage =
								'Waktu tunggu lokasi habis. Ketuk peta untuk memasang pin secara manual.';
						} else {
							mapMessage =
								'Lokasi tidak bisa dibaca. Ketuk peta untuk memasang pin secara manual.';
						}
					},
					{
						enableHighAccuracy: false,
						timeout: 8000,
						maximumAge: 60_000
					}
				);
			};
			locateButton?.addEventListener('click', onLocate);

			cleanup = () => {
				locating = false;
				clearTimeout(sizeTimer);
				resizeObserver.disconnect();
				geocodeAbort?.abort();
				locateButton?.removeEventListener('click', onLocate);
				map.remove();
			};
		})();
		return {
			destroy: () => {
				cleanup();
			}
		};
	}

	onMount(() => {
		// Kembali dari cache/halaman bayar (bfcache/DOKU): sembunyikan overlay,
		// sinkronkan keranjang dari penyimpanan, dan tandai bila baru saja submit.
		const onPageShow = (): void => {
			loading = false;
			cart.sync();
			directBuy = data.directMode ? readDirectBuy() : null;
			if (sessionStorage.getItem(SUBMITTED_KEY)) {
				justSubmitted = true;
				clearDraft();
			}
		};
		window.addEventListener('pageshow', onPageShow);
		return () => {
			window.removeEventListener('pageshow', onPageShow);
		};
	});
</script>

<svelte:head>
	<title>Checkout — KURMAPLUS</title>
	<meta name="description" content="Isi data pengiriman, pilih pengiriman dan tanggal kirim, lalu bayar." />
</svelte:head>

<PageHeader />

<main class="wrap">
	<h1>Checkout</h1>

	{#if form?.message}
		<div class="error-box" role="alert">{form.message}</div>
	{:else if formNotice}
		<div class="error-box" role="alert">{formNotice}</div>
	{/if}

	{#if justSubmitted || rows.length === 0}
		{#if form?.code}
			<p class="muted">
				Pesanan <strong>{form.code}</strong> sudah tersimpan. Buka halaman pesanan untuk
				melanjutkan pembayaran.
			</p>
			<div class="post-submit-actions">
				<a class="btn" href={`/pesanan/${form.code}`}>Lihat pesanan {form.code}</a>
				<a class="btn btn-secondary" href="/katalog">Kembali ke katalog</a>
			</div>
		{:else if justSubmitted}
			<p class="muted">
				Pesanan Anda baru saja dikirim ke halaman pembayaran. Cek status atau lanjutkan pembayaran
				melalui menu Lacak pesanan.
			</p>
			<div class="post-submit-actions">
				<a class="btn" href="/lacak">Lacak pesanan</a>
				<a class="btn btn-secondary" href="/katalog">Kembali ke katalog</a>
			</div>
		{:else}
			{#if data.directMode && directBuy === null}
				<p class="muted">
					Sesi beli langsung sudah berakhir — pilih produknya lagi untuk membeli langsung.
				</p>
			{:else}
				<p class="muted">Keranjang masih kosong.</p>
			{/if}
			<a class="btn" href="/katalog">Pilih kurma</a>
		{/if}
	{:else}
		{#if !data.storeOpen}
			<div class="error-box" role="alert">
				Maaf, toko sedang tutup sementara sehingga pesanan baru belum bisa dibuat. Silakan
				kembali lagi nanti.
			</div>
		{/if}

		<form id="form-checkout" method="POST" onsubmit={handleSubmit} oninvalidcapture={handleInvalid} oninputcapture={onInputCapture} onchange={saveDraft}>
			<input type="hidden" name="items" value={itemsJson} />
			<input type="hidden" name="lat" value={latValue} />
			<input type="hidden" name="lng" value={lngValue} />
			<input type="hidden" name="city" value={cityValue} />

			<section class="acc" aria-labelledby="kontak-heading">
				<h2 class="acc-h2" id="kontak-heading">
				<button
					type="button"
					class="acc-head"
					aria-expanded={kontakOpen}
					aria-controls="kontak-body"
					onclick={() => (kontakOpen = !kontakOpen)}
				>
					<span class="acc-title"><span class="step-num">1</span>Informasi Pribadi</span>
					<span class="badge" class:badge-ok={kontakLengkap} class:badge-off={!kontakLengkap}>
						{#if kontakLengkap}
							<svg class="acc-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" /></svg>Lengkap
						{:else}
							<svg class="acc-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1 5h2v7h-2V7Zm0 9h2v2h-2v-2Z" /></svg>Belum
						{/if}
					</span>
					<svg class="acc-chevron" class:is-open={kontakOpen} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 10l5 5 5-5z" /></svg>
				</button>
				</h2>
				<div id="kontak-body" class="acc-body" hidden={!kontakOpen}>
				<div class="field">
					<label class="sr-only" for="customerName">Nama</label>
					<input
						id="customerName"
						name="customerName"
						type="text"
						autocomplete="name"
						placeholder="Nama *"
						required
						minlength="2"
						bind:value={nameValue}
					/>
				</div>
				<div class="field">
					<label class="sr-only" for="customerPhone">Nomor WhatsApp</label>
					<input
						id="customerPhone"
						name="customerPhone"
						type="tel"
						inputmode="tel"
						autocomplete="tel"
						placeholder="Nomor WhatsApp (08xxxxxxxxxx) *"
						required
						bind:value={phoneValue}
					/>
				</div>
				<div class="field">
					<label class="sr-only" for="email">Email</label>
					<input
						id="email"
						name="email"
						type="email"
						inputmode="email"
						autocomplete="email"
						placeholder="Email *"
						required
						bind:value={emailValue}
					/>
				</div>
				</div>
			</section>

			<hr class="divider" />

			<section class="acc" aria-labelledby="lokasi-heading">
				<h2 class="acc-h2" id="lokasi-heading">
				<button
					type="button"
					class="acc-head"
					aria-expanded={lokasiOpen}
					aria-controls="lokasi-body"
					onclick={() => (lokasiOpen = !lokasiOpen)}
				>
					<span class="acc-title"><span class="step-num">2</span>Lokasi pengiriman</span>
					<span class="badge" class:badge-ok={lokasiLengkap} class:badge-off={!lokasiLengkap}>
						{#if lokasiLengkap}
							<svg class="acc-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" /></svg>Lengkap
						{:else}
							<svg class="acc-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1 5h2v7h-2V7Zm0 9h2v2h-2v-2Z" /></svg>Belum
						{/if}
					</span>
					<svg class="acc-chevron" class:is-open={lokasiOpen} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 10l5 5 5-5z" /></svg>
				</button>
				</h2>
				<div id="lokasi-body" class="acc-body" hidden={!lokasiOpen}>
				{#if lokasiOpen}
					<div class="map-block">
						<div id="peta-checkout" class="map" role="application" aria-label="Peta lokasi pengiriman" use:mapSetup></div>
						<button type="button" id="tombol-lokasi" class="btn btn-secondary" disabled={locating}>
							{locating ? 'Mencari lokasi Anda…' : 'Gunakan lokasi saya'}
						</button>
						{#if mapMessage}
							<p class="error-text" role="status">{mapMessage}</p>
						{:else if locating}
							<p class="hint" role="status">Membaca posisi perangkat…</p>
						{:else if geocoding}
							<p class="hint" role="status">Mengambil alamat dari titik pin…</p>
						{:else if pinSet}
							<p class="hint">Titik tujuan terpasang: {latValue}, {lngValue}.</p>
						{:else}
							<p class="hint">Ketuk peta atau pakai tombol Lokasi saya untuk memasang titik tujuan kurir.</p>
						{/if}
					</div>
				{/if}
				{#if pinSet}
					<div class="field">
						<label class="sr-only" for="address">Alamat</label>
						<textarea
							id="address"
							name="address"
							placeholder="Alamat lengkap (lengkapi nomor rumah / blok) *"
							required
							minlength="5"
							autocomplete="street-address"
							bind:value={addressValue}
						></textarea>
					</div>
					<div class="field">
						<label class="sr-only" for="note">Patokan atau catatan (opsional)</label>
						<input
							id="note"
							name="note"
							type="text"
							placeholder="Patokan atau catatan (opsional)"
							maxlength="500"
							bind:value={noteValue}
						/>
					</div>
				{/if}
				</div>
			</section>

			<hr class="divider" />

			<section aria-labelledby="kurir-heading">
				<h2 id="kurir-heading" class="step-h2"><span class="step-num">3</span>Pengiriman</h2>
				<div class="choice-list" role="radiogroup" aria-labelledby="kurir-heading">
					<label class="choice" class:choice-on={courierValue === 'COD'}>
						<input type="radio" name="courier" value="COD" bind:group={courierValue} />
						<span class="choice-label">COD</span>
					</label>
					<label class="choice" class:choice-on={courierValue === 'Grab'}>
						<input type="radio" name="courier" value="Grab" bind:group={courierValue} />
						<span class="choice-label"><svg class="choice-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M19.44 9.03L15.41 5H11v2h3.59l2 2H5c-2.8 0-5 2.2-5 5s2.2 5 5 5c2.46 0 4.45-1.69 4.9-4h1.65l2.77-2.77c-.21.54-.32 1.14-.32 1.77 0 2.8 2.2 5 5 5s5-2.2 5-5c0-2.65-1.97-4.77-4.56-4.97zM7.82 15C7.4 16.15 6.28 17 5 17c-1.63 0-3-1.37-3-3s1.37-3 3-3c1.28 0 2.4.85 2.82 2H11v2H7.82zM19 17c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z" /></svg>Grab</span>
					</label>
					<label class="choice" class:choice-on={courierValue === 'Gojek'}>
						<input type="radio" name="courier" value="Gojek" bind:group={courierValue} />
						<span class="choice-label"><svg class="choice-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M19.44 9.03L15.41 5H11v2h3.59l2 2H5c-2.8 0-5 2.2-5 5s2.2 5 5 5c2.46 0 4.45-1.69 4.9-4h1.65l2.77-2.77c-.21.54-.32 1.14-.32 1.77 0 2.8 2.2 5 5 5s5-2.2 5-5c0-2.65-1.97-4.77-4.56-4.97zM7.82 15C7.4 16.15 6.28 17 5 17c-1.63 0-3-1.37-3-3s1.37-3 3-3c1.28 0 2.4.85 2.82 2H11v2H7.82zM19 17c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z" /></svg>Gojek</span>
					</label>
				</div>
				<!-- Kalimat tetap, bukan teks dari pengaturan toko. Dulu kotak ini
				     diisi `shipping_info_text` yang ditulis manual dan memuat
				     tanggal kirim — isinya "Sabtu & Minggu, 21–22 Nov" padahal
				     tanggal itu sudah lewat. Tanggal kirim yang benar sudah
				     tampil sebagai pilihan di bagian "Tanggal kirim" di bawah,
				     dihitung sistem setiap saat. -->
				<p class="info-box">
					Ongkir mengikuti tarif pengiriman, dibayar langsung saat barang datang — di luar
					total ini.
				</p>
			</section>

			<hr class="divider" />

			<section aria-labelledby="tanggal-heading">
				<h2 id="tanggal-heading" class="step-h2"><span class="step-num">4</span>Tanggal kirim</h2>
				<input type="hidden" name="deliveryDate" value={dateValue} />
				<DeliveryCalendar
					options={activeDeliveryDates}
					closedDates={data.closedDates}
					value={dateValue}
					onSelect={selectDeliveryDate}
					labelledby="tanggal-heading"
				/>
				<p class="hint">
					{#if courierValue === 'COD'}
						COD bebas pilih tanggal mulai besok hingga 4 minggu ke depan. Setiap tanggal memiliki batas kuota harian.
					{:else}
						Pesanan setelah Kamis 23.59 dimulai dari akhir pekan berikutnya.
					{/if}
				</p>
			</section>

			<hr class="divider" />

			<section aria-labelledby="ringkasan-heading">
				<h2 id="ringkasan-heading" class="step-h2"><span class="step-num">5</span>Ringkasan</h2>
				<ul class="summary-list">
					{#each rows as row (row.productId)}
						<li>
							<span>{row.name} × {row.qty}</span>
							<span class="tabular">{formatRupiah(row.priceIdr * row.qty)}</span>
						</li>
					{/each}
				</ul>
				<div class="total-row">
					<span>Total</span>
					<strong class="tabular">{formatRupiah(subtotal)}</strong>
				</div>
			</section>

		</form>
	{/if}
</main>

<!-- Bilah tombol di luar .wrap agar lebarnya rata kiri-kanan seperti halaman lain. -->
{#if !justSubmitted && rows.length > 0}
	<div class="sticky-bar" use:stickyBar>
		<div class="sticky-inner">
			<button
				type="submit"
				form="form-checkout"
				class="btn"
				disabled={!data.storeOpen || loading} aria-busy={loading}>
				{data.storeOpen ? `Bayar ${formatRupiah(subtotal)} dengan QRIS` : 'Toko sedang tutup'}
			</button>
		</div>
	</div>
{/if}

<ProsesLoader show={loading} />

<PageFooter />

<style>
	/* Tombol lokasi: isian putih solid (senada tombol "Keranjang" di detail). */
	.map-block .btn-secondary {
		background: var(--card);
	}

	.map-block {
		display: grid;
		gap: 0.625rem;
		margin-bottom: 0;
	}

	/* isolation: z-index internal peta Leaflet tidak boleh menutupi tombol di atasnya. */
	.map {
		width: 100%;
		height: 240px;
		border: 1.5px solid var(--sand);
		border-radius: var(--radius-m);
		overflow: hidden;
		background: var(--sand);
		isolation: isolate;
	}

	:global(.map .leaflet-tile),
	:global(.map .leaflet-container img) {
		max-width: none;
	}

	.choice-label {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
	}

	.choice-icon {
		display: block;
		flex: none;
		width: 18px;
		height: 18px;
	}

	.choice-list {
		display: grid;
		gap: 0.625rem;
		margin-bottom: 0.875rem;
	}

	.choice {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		min-height: 48px;
		padding: 0.5rem 0.875rem;
		border: 1.5px solid var(--sand);
		border-radius: var(--radius-m);
		background: var(--card);
		font-weight: 700;
		cursor: pointer;
	}

	.choice input {
		width: 1.25rem;
		height: 1.25rem;
		accent-color: var(--rust);
	}

	.choice:has(input:checked),
	.choice-on {
		border-color: var(--rust);
		background: #f9efe8;
		background: color-mix(in srgb, var(--rust) 7%, var(--card));
	}

	.choice:has(input:disabled) {
		opacity: 0.55;
		cursor: not-allowed;
	}

	/* Kategori form (dropdown) dengan status lengkap/belum di judulnya. */
	.acc-h2 {
		margin: 0;
	}

	.acc-head {
		display: flex;
		width: 100%;
		min-height: 48px;
		align-items: center;
		gap: 0.5rem;
		padding: 0;
		border: none;
		background: transparent;
		color: inherit;
		font-family: inherit;
		font-size: inherit;
		font-weight: inherit;
		text-align: left;
		cursor: pointer;
	}

	.acc-title {
		flex: 1;
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
	}

	.step-h2 {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.step-num {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.5rem;
		height: 1.5rem;
		flex: none;
		border-radius: 999px;
		background: var(--sand);
		color: var(--ink);
		font-family: 'Figtree', system-ui, sans-serif;
		font-size: 0.8125rem;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}

	.acc-icon {
		width: 0.875rem;
		height: 0.875rem;
		flex: none;
	}

	.acc-chevron {
		width: 1.25rem;
		height: 1.25rem;
		flex: none;
		transition: transform 150ms ease-out;
	}

	.acc-chevron.is-open {
		transform: rotate(180deg);
	}

	.acc-body {
		display: grid;
		gap: 0.625rem;
		padding-top: 0.25rem;
	}

	.acc-body[hidden] {
		display: none;
	}

	.acc-body .field {
		margin-bottom: 0;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}

	.summary-list {
		list-style: none;
		margin: 0 0 0.75rem;
		padding: 0;
	}

	.summary-list li {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.375rem 0;
	}

	.total-row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		font-size: 1.125rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--sand);
	}

	.post-submit-actions {
		display: grid;
		gap: 0.625rem;
		margin-top: 0.75rem;
	}
</style>
