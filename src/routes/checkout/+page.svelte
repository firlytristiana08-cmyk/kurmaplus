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
	import { focusDialog } from '#lib/focus-dialog';
	import { clearInvalid, handleInvalid } from '#lib/validation';
	import type { CheckoutData } from './+page.server';

	let { data, form }: { data: CheckoutData; form?: { message?: string; code?: string } } = $props();

	let nameValue = $state('');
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

	let activeReseller = $state<{ name: string; email: string } | null>(untrack(() => data.reseller));
	let verifiedEmail = $state<string | null>(untrack(() => data.verifiedEmail));
	const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

	function normalizeClientEmail(raw: string): string | null {
		const clean = raw.trim().toLowerCase();
		return clean && clean.length <= 100 && EMAIL_RE.test(clean) ? clean : null;
	}

	const normalizedTypedEmail = $derived(normalizeClientEmail(emailValue));
	const isEmailVerified = $derived(
		Boolean(verifiedEmail && normalizedTypedEmail && verifiedEmail === normalizedTypedEmail)
	);
	const isResellerMode = $derived(Boolean(activeReseller && isEmailVerified));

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
				const unitPrice =
					isResellerMode && product.resellerPriceIdr && product.resellerPriceIdr > 0
						? product.resellerPriceIdr
						: product.priceIdr;
				found.push({
					productId: item.productId,
					name: product.name,
					weightGrams: product.weightGrams,
					priceIdr: unitPrice,
					qty: item.qty,
					stock: product.stock
				});
			}
		}
		return found;
	});

	const subtotal = $derived(rows.reduce((sum, row) => sum + row.priceIdr * row.qty, 0));
	const resellerMinShortfall = $derived(
		isResellerMode && data.resellerMinSubtotalIdr > 0
			? Math.max(0, data.resellerMinSubtotalIdr - subtotal)
			: 0
	);
	let emailPromoOverride = $state<{ eligible: boolean; reason: string | null } | null>(null);
	const promoActiveEligible = $derived(
		emailPromoOverride ? emailPromoOverride.eligible : data.promo.eligible
	);
	let appliedVoucherId = $state('');
	let voucherModalOpen = $state(false);
	let voucherChoice = $state('');

	interface VoucherCard {
		id: string;
		title: string;
		desc: string;
		percent: number;
		tone: 'rust' | 'olive';
		eligible: boolean;
		savingIdr: number;
		reasonText: string;
	}

	const firstOrderMeetsMin = $derived(subtotal >= data.promo.minSubtotalIdr);
	const rawFirstOrderSaving = $derived(
		data.promo.enabled && subtotal > 0 && firstOrderMeetsMin
			? Math.min(
					Math.floor((subtotal * data.promo.percent) / 100),
					data.promo.maxDiscountIdr,
					subtotal
				)
			: 0
	);
	let otpStep = $state<'idle' | 'sent'>('idle');
	let otpCode = $state('');
	let otpSending = $state(false);
	let otpVerifying = $state(false);
	let otpError = $state('');
	let otpSuccess = $state('');
	let otpPreviewCode = $state('');
	let otpCooldown = $state(0);

	const distinctProductCount = $derived(new Set(rows.map((r) => r.productId)).size);
	const bundlingHasMultipleVariants = $derived(distinctProductCount >= 2);
	const bundlingEligible = $derived(
		data.bundlingPromo.enabled &&
			bundlingHasMultipleVariants &&
			subtotal >= data.bundlingPromo.minSubtotalIdr
	);
	const rawBundlingBaseSaving = $derived(
		data.bundlingPromo.enabled && subtotal > 0
			? Math.min(
					Math.floor((subtotal * data.bundlingPromo.percent) / 100),
					data.bundlingPromo.maxDiscountIdr,
					subtotal
				)
			: 0
	);
	const allVouchers = $derived.by((): VoucherCard[] => {
		if (isResellerMode) return [];
		const list: VoucherCard[] = [];
		if (data.promo.enabled) {
			const canClaimFirstOrder = promoActiveEligible && isEmailVerified && firstOrderMeetsMin;
			let reasonText = '';
			if (!promoActiveEligible) {
				reasonText = 'Sudah pernah dipakai di email atau perangkat ini.';
			} else if (!isEmailVerified) {
				reasonText = 'Verifikasi email (OTP) di Langkah 1 untuk mengklaim voucher ini.';
			} else if (!firstOrderMeetsMin) {
				const kurang = Math.max(0, data.promo.minSubtotalIdr - subtotal);
				reasonText = `Tambah belanja ${formatRupiah(kurang)} lagi (min. ${formatRupiah(data.promo.minSubtotalIdr)}).`;
			}
			const minPart =
				data.promo.minSubtotalIdr > 0 ? ` · Min. ${formatRupiah(data.promo.minSubtotalIdr)}` : '';
			list.push({
				id: 'first_order',
				title: 'Promo Pemesan Pertama',
				desc: `Diskon ${data.promo.percent}% · Maks. ${formatRupiah(data.promo.maxDiscountIdr)}${minPart}`,
				percent: data.promo.percent,
				tone: 'rust',
				eligible: canClaimFirstOrder,
				savingIdr: canClaimFirstOrder ? rawFirstOrderSaving : 0,
				reasonText
			});
		}
		if (data.bundlingPromo.enabled) {
			let reasonText = '';
			if (!bundlingEligible) {
				if (!bundlingHasMultipleVariants) {
					reasonText = `Pilih min. 2 varian produk berbeda & min. belanja ${formatRupiah(data.bundlingPromo.minSubtotalIdr)}.`;
				} else {
					const kurang = Math.max(0, data.bundlingPromo.minSubtotalIdr - subtotal);
					reasonText = `Tambah belanja ${formatRupiah(kurang)} lagi (min. ${formatRupiah(data.bundlingPromo.minSubtotalIdr)}).`;
				}
			}
			list.push({
				id: 'bundling',
				title: 'Promo Bundling',
				desc: `Diskon ${data.bundlingPromo.percent}% · Maks. ${formatRupiah(data.bundlingPromo.maxDiscountIdr)} · Min. ${formatRupiah(data.bundlingPromo.minSubtotalIdr)}`,
				percent: data.bundlingPromo.percent,
				tone: 'olive',
				eligible: bundlingEligible,
				savingIdr: bundlingEligible ? rawBundlingBaseSaving : 0,
				reasonText
			});
		}
		return list;
	});
	const eligibleVouchers = $derived(allVouchers.filter((v) => v.eligible));
	const activeVoucher = $derived(
		eligibleVouchers.find((v) => v.id === appliedVoucherId) ?? null
	);
	const discountIdr = $derived(activeVoucher ? activeVoucher.savingIdr : 0);
	const totalPayable = $derived(Math.max(0, subtotal - discountIdr));

	$effect(() => {
		if (appliedVoucherId === 'first_order' && (!promoActiveEligible || !isEmailVerified)) {
			appliedVoucherId = '';
			saveDraft();
		} else if (appliedVoucherId === 'bundling' && !bundlingEligible) {
			appliedVoucherId = '';
			saveDraft();
		}
	});

	$effect(() => {
		if (otpCooldown <= 0) return;
		const timer = setTimeout(() => {
			otpCooldown = Math.max(0, otpCooldown - 1);
		}, 1000);
		return () => clearTimeout(timer);
	});

	function applyCustomerProfile(
		profile: NonNullable<typeof data.verifiedProfile>,
		force = false
	): boolean {
		let filled = false;
		if (force || !nameValue.trim()) {
			nameValue = profile.customerName;
			filled = true;
		}
		if ((force || !emailValue.trim()) && profile.email) {
			emailValue = profile.email;
			filled = true;
		}
		if ((force || !addressValue.trim()) && profile.address) {
			addressValue = profile.address;
			filled = true;
		}
		if ((force || !cityValue.trim()) && profile.city) {
			cityValue = profile.city;
		}
		if ((force || !noteValue.trim()) && profile.note) {
			noteValue = profile.note;
		}
		if ((force || !pinSet) && profile.lat && profile.lng) {
			latValue = String(profile.lat);
			lngValue = String(profile.lng);
			pinSet = true;
			filled = true;
		}
		if (filled) saveDraft();
		return filled;
	}

	async function sendEmailOtp(): Promise<void> {
		if (!normalizedTypedEmail || otpSending || otpCooldown > 0) return;
		otpSending = true;
		otpError = '';
		otpSuccess = '';
		try {
			const res = await fetch('/api/otp/request', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email: emailValue })
			});
			const payload = (await res.json()) as {
				ok?: boolean;
				message?: string;
				previewMode?: boolean;
				previewCode?: string;
			};
			if (!res.ok || !payload.ok) {
				otpError = payload.message || 'Gagal mengirim kode OTP.';
				return;
			}
			otpStep = 'sent';
			otpCode = '';
			otpCooldown = 60;
			otpPreviewCode = payload.previewMode && payload.previewCode ? payload.previewCode : '';
			otpSuccess = payload.previewMode
				? 'Kode OTP pratinjau dibuat untuk pengujian lokal.'
				: 'Kode OTP dikirim ke email Anda. Periksa kotak masuk atau folder spam.';
		} catch {
			otpError = 'Gagal terhubung ke server OTP.';
		} finally {
			otpSending = false;
		}
	}

	async function confirmEmailOtp(): Promise<void> {
		const cleanOtp = otpCode.replace(/[^\d]/g, '');
		if (cleanOtp.length < 4 || otpVerifying) return;
		otpVerifying = true;
		otpError = '';
		otpSuccess = '';
		try {
			const res = await fetch('/api/otp/verify', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email: emailValue, otp: cleanOtp })
			});
			const payload = (await res.json()) as {
				ok?: boolean;
				email?: string;
				message?: string;
				profile?: NonNullable<typeof data.verifiedProfile> | null;
				reseller?: { name: string; email: string } | null;
				promoEligible?: boolean;
				promoReason?: string | null;
			};
			if (!res.ok || !payload.ok || !payload.email) {
				otpError = payload.message || 'Kode OTP tidak cocok.';
				return;
			}
			verifiedEmail = payload.email;
			activeReseller = payload.reseller ?? null;
			if (payload.reseller) {
				appliedVoucherId = '';
				voucherChoice = '';
			}
			otpStep = 'idle';
			otpCode = '';
			otpPreviewCode = '';
			if (typeof payload.promoEligible === 'boolean') {
				emailPromoOverride = {
					eligible: payload.promoEligible,
					reason: payload.promoReason ?? null
				};
			}
			if (payload.profile) {
				applyCustomerProfile(payload.profile, true);
				otpSuccess = 'Email terverifikasi. Data pesanan terakhir otomatis diisi.';
			} else {
				otpSuccess = 'Email berhasil diverifikasi.';
			}
		} catch {
			otpError = 'Gagal memverifikasi kode OTP.';
		} finally {
			otpVerifying = false;
		}
	}

	async function resetVerifiedEmail(): Promise<void> {
		await fetch('/api/otp/session', { method: 'DELETE' }).catch(() => {});
		verifiedEmail = null;
		activeReseller = null;
		otpStep = 'idle';
		otpCode = '';
		otpError = '';
		otpSuccess = '';
		otpPreviewCode = '';
	}

	$effect(() => {
		if (!voucherModalOpen) return;
		const prevOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			document.body.style.overflow = prevOverflow;
		};
	});

	function openVoucherModal(): void {
		voucherChoice = appliedVoucherId || (eligibleVouchers[0]?.id ?? '');
		voucherModalOpen = true;
	}

	function closeVoucherModal(): void {
		voucherModalOpen = false;
	}

	function applySelectedVoucher(): void {
		appliedVoucherId = voucherChoice;
		voucherModalOpen = false;
		saveDraft();
	}

	function removeVoucher(): void {
		appliedVoucherId = '';
		voucherChoice = '';
		voucherModalOpen = false;
		saveDraft();
	}

	$effect(() => {
		if (!data.promo.enabled) return;
		const cleanEmail = normalizeClientEmail(emailValue);
		if (!cleanEmail) {
			emailPromoOverride = null;
			return;
		}
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const res = await fetch(`/api/promo-check?email=${encodeURIComponent(cleanEmail)}`, {
					signal: controller.signal
				});
				if (!res.ok) return;
				const payload = (await res.json()) as { eligible?: boolean; reason?: string };
				emailPromoOverride = {
					eligible: Boolean(payload.eligible),
					reason: payload.reason ?? null
				};
			} catch {
				/* abaikan jika dibatalkan */
			}
		}, 350);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});
	const itemsJson = $derived(JSON.stringify(rows.map((row) => ({ productId: row.productId, qty: row.qty }))));

	// Status kategori: terisi lengkap DAN formatnya benar (aturan server diikuti).
	const kontakLengkap = $derived(
		nameValue.trim().length >= 2 &&
			nameValue.trim().length <= 80 &&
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
		email: string;
		address: string;
		city: string;
		note: string;
		courier: string;
		date: string;
		lat: string;
		lng: string;
		pin: boolean;
		voucher?: string;
		savedAt: number;
	};

	const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
	const SUBMITTED_KEY = CHECKOUT_SUBMITTED_KEY;
	const DRAFT_KEY = CHECKOUT_DRAFT_KEY;

	function draftOf(): CheckoutDraft {
		return {
			name: nameValue,
			email: emailValue,
			address: addressValue,
			city: cityValue,
			note: noteValue,
			courier: courierValue,
			date: dateValue,
			lat: latValue,
			lng: lngValue,
			pin: pinSet,
			voucher: appliedVoucherId,
			savedAt: Date.now()
		};
	}

	function applyDraft(draft: CheckoutDraft): boolean {
		if (Date.now() - draft.savedAt > DRAFT_TTL_MS) return false;
		nameValue = draft.name;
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
		appliedVoucherId =
			!data.reseller &&
			((draft.voucher === 'first_order' && data.promo.enabled && data.promo.eligible) ||
				(draft.voucher === 'bundling' && data.bundlingPromo.enabled))
				? draft.voucher
				: '';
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
			untrack(() => {
				if (data.verifiedEmail && (!emailValue.trim() || data.reseller)) {
					emailValue = data.verifiedEmail;
				}
				if (data.verifiedProfile && !nameValue.trim() && !addressValue.trim()) {
					applyCustomerProfile(data.verifiedProfile, false);
				}
				if (data.reseller && !nameValue.trim()) {
					nameValue = data.reseller.name;
				}
			});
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
			if (payload.address) {
				addressValue = payload.address;
			}
			if (payload.city && data.cities.includes(payload.city)) {
				cityValue = payload.city;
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
			mapMessage = 'Pasang titik tujuan di peta dulu: ketuk peta atau pakai tombol Lokasi saya.';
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
	<title>Checkout | KURMAPLUS</title>
	<meta name="robots" content="noindex, nofollow" />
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
					Sesi beli langsung sudah berakhir. Pilih produknya lagi untuk membeli langsung.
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
				<div class="wa-otp-box">
					{#if isEmailVerified}
						<div class="wa-otp-verified">
							<span class="badge badge-ok">
								{isResellerMode ? 'Email terverifikasi · Reseller' : 'Email terverifikasi'}
							</span>
							<button type="button" class="wa-otp-link" onclick={resetVerifiedEmail}>
								Ganti email
							</button>
						</div>
					{:else if otpStep === 'sent'}
						<p class="wa-otp-hint">Masukkan kode OTP 6 digit dari email Anda:</p>
						<div class="wa-otp-row">
							<label class="sr-only" for="otpCodeInput">Kode OTP Email</label>
							<input
								id="otpCodeInput"
								type="text"
								inputmode="numeric"
								autocomplete="one-time-code"
								maxlength="6"
								placeholder="Kode OTP (6 digit)"
								bind:value={otpCode}
							/>
							<button
								type="button"
								class="btn-otp"
								disabled={otpVerifying || otpCode.replace(/[^\d]/g, '').length < 4}
								onclick={confirmEmailOtp}
							>
								{otpVerifying ? 'Cek…' : 'Verifikasi'}
							</button>
						</div>
						<div class="wa-otp-meta">
							<button
								type="button"
								class="wa-otp-link"
								disabled={otpSending || otpCooldown > 0}
								onclick={sendEmailOtp}
							>
								{otpCooldown > 0 ? `Kirim ulang (${otpCooldown}d)` : 'Kirim ulang OTP'}
							</button>
							{#if otpPreviewCode}
								<span class="wa-otp-preview">Pratinjau lokal: <strong>{otpPreviewCode}</strong></span>
							{/if}
						</div>
					{:else}
						<div class="wa-otp-idle">
							<span class="wa-otp-hint">
								Verifikasi email untuk isi otomatis data lama &amp; klaim promo pengguna pertama.
							</span>
							<button
								type="button"
								class="btn-otp-outline"
								disabled={!normalizedTypedEmail || otpSending}
								onclick={sendEmailOtp}
							>
								{otpSending ? 'Mengirim…' : 'Kirim OTP'}
							</button>
						</div>
					{/if}
					{#if otpError}
						<p class="wa-otp-msg is-err" role="alert">{otpError}</p>
					{:else if otpSuccess}
						<p class="wa-otp-msg is-ok">{otpSuccess}</p>
					{/if}
				</div>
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
					Ongkir mengikuti tarif pengiriman, dibayar langsung saat barang datang (di luar
					total ini).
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

			<section aria-labelledby="voucher-heading">
				<h2 id="voucher-heading" class="step-h2"><span class="step-num">5</span>Voucher promo</h2>
				<input type="hidden" name="applyVoucher" value={appliedVoucherId} />
				<button
					type="button"
					class="voucher-trigger"
					class:is-applied={discountIdr > 0}
					onclick={openVoucherModal}
				>
					<svg class="voucher-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
						<path d="M21 10V6c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v4c1.1 0 2 .9 2 2s-.9 2-2 2v4c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-4c-1.1 0-2-.9-2-2s.9-2 2-2zm-9 6c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4z" />
					</svg>
					<span class="voucher-main">
						{#if activeVoucher && discountIdr > 0}
							<span class="voucher-title">{activeVoucher.title}</span>
							<span class="voucher-sub">Hemat {formatRupiah(discountIdr)} · Ketuk untuk ubah</span>
						{:else if eligibleVouchers.length > 0}
							<span class="voucher-title">Klaim voucher promo</span>
							<span class="voucher-sub">{eligibleVouchers.length} voucher siap dipakai</span>
						{:else if allVouchers.length > 0}
							<span class="voucher-title">Klaim voucher promo</span>
							<span class="voucher-sub">{allVouchers.length} promo tersedia · Ketuk untuk lihat syarat</span>
						{:else if isResellerMode}
							<span class="voucher-title">Harga Reseller B2B Aktif</span>
							<span class="voucher-sub">Promo voucher retail tidak berlaku untuk akun reseller</span>
						{:else}
							<span class="voucher-title">Klaim voucher promo</span>
							<span class="voucher-sub">Belum ada voucher promo yang aktif</span>
						{/if}
					</span>
					{#if discountIdr > 0}
						<span class="badge badge-ok">Dipakai</span>
					{:else if eligibleVouchers.length > 0}
						<span class="badge badge-avail">Pilih</span>
					{:else}
						<svg class="voucher-arrow" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
					{/if}
				</button>
			</section>

			<hr class="divider" />

			<section aria-labelledby="ringkasan-heading">
				<h2 id="ringkasan-heading" class="step-h2"><span class="step-num">6</span>Ringkasan</h2>
				<ul class="summary-list">
					{#each rows as row (row.productId)}
						<li>
							<span>{row.name} × {row.qty}</span>
							<span class="tabular">{formatRupiah(row.priceIdr * row.qty)}</span>
						</li>
					{/each}
				</ul>
				{#if activeVoucher && discountIdr > 0}
					<div class="subtotal-row">
						<span>Subtotal</span>
						<span class="tabular">{formatRupiah(subtotal)}</span>
					</div>
					<div class="promo-row">
						<span>{activeVoucher.title}</span>
						<span class="tabular">-{formatRupiah(discountIdr)}</span>
					</div>
				{/if}
				<div class="total-row">
					<span>Total</span>
					<strong class="tabular">{formatRupiah(totalPayable)}</strong>
				</div>
				{#if isResellerMode && resellerMinShortfall > 0}
					<p class="error-text" role="alert">
						Minimal belanja reseller {formatRupiah(data.resellerMinSubtotalIdr)} (kurang {formatRupiah(resellerMinShortfall)} lagi).
					</p>
				{/if}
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
				disabled={!data.storeOpen || loading || resellerMinShortfall > 0} aria-busy={loading}>
				{#if !data.storeOpen}
					Toko sedang tutup
				{:else if resellerMinShortfall > 0}
					Minimal belanja reseller {formatRupiah(data.resellerMinSubtotalIdr)}
				{:else}
					Bayar {formatRupiah(totalPayable)} dengan QRIS
				{/if}
			</button>
		</div>
	</div>
{/if}

<ProsesLoader show={loading} />

{#if voucherModalOpen}
	<div
		class="modal-backdrop"
		role="dialog"
		aria-modal="true"
		aria-labelledby="voucher-modal-title"
		tabindex="-1"
		use:focusDialog
		onclick={closeVoucherModal}
		onkeydown={(event) => event.key === 'Escape' && closeVoucherModal()}
	>
		<div class="voucher-modal" role="presentation" onclick={(e) => e.stopPropagation()}>
			<h2 id="voucher-modal-title">Voucher promo</h2>
			{#if allVouchers.length === 0}
				<p class="info-box">Belum ada voucher promo yang aktif saat ini.</p>
				<button type="button" class="btn btn-secondary" onclick={closeVoucherModal}>Tutup</button>
			{:else}
				<p class="muted">Pilih maksimal 1 voucher promo untuk pesanan ini.</p>
				<div class="voucher-list" role="radiogroup" aria-labelledby="voucher-modal-title">
					{#each allVouchers as voucher (voucher.id)}
						<label
							class="voucher-option"
							class:is-picked={voucher.eligible && voucherChoice === voucher.id}
							class:is-disabled={!voucher.eligible}
						>
							<span
								class="voucher-stub"
								class:tone-olive={voucher.tone === 'olive'}
								aria-hidden="true"
							>
								<span class="voucher-stub-pct">{voucher.percent}%</span>
								<span class="voucher-stub-tag">DISKON</span>
							</span>
							<span class="voucher-option-body">
								<span class="voucher-option-top">
									<strong>{voucher.title}</strong>
									<span
										class="voucher-chip"
										class:is-ready={voucher.eligible}
									>
										{voucher.eligible ? 'Siap dipakai' : 'Belum memenuhi syarat'}
									</span>
								</span>
								<span class="voucher-desc">{voucher.desc}</span>
								{#if voucher.eligible}
									<span class="voucher-saving">Hemat {formatRupiah(voucher.savingIdr)}</span>
								{:else}
									<span class="voucher-reason">{voucher.reasonText}</span>
								{/if}
							</span>
							<input
								type="radio"
								name="voucherPick"
								value={voucher.id}
								disabled={!voucher.eligible}
								bind:group={voucherChoice}
							/>
						</label>
					{/each}
				</div>
				<div class="voucher-modal-actions">
					{#if appliedVoucherId}
						<button type="button" class="btn btn-secondary" onclick={removeVoucher}>Lepas voucher</button>
					{:else}
						<button type="button" class="btn btn-secondary" onclick={closeVoucherModal}>
							{eligibleVouchers.length === 0 ? 'Tutup' : 'Batal'}
						</button>
					{/if}
					{#if eligibleVouchers.length > 0}
						<button type="button" class="btn" disabled={!voucherChoice} onclick={applySelectedVoucher}>
							Pakai voucher
						</button>
					{/if}
				</div>
			{/if}
		</div>
	</div>
{/if}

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
		background: #f9f2ec;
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
		font-family: 'Sora', system-ui, sans-serif;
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

	.subtotal-row,
	.promo-row {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.25rem 0;
		font-size: 0.9375rem;
	}

	.subtotal-row {
		border-top: 1px solid var(--sand);
		padding-top: 0.5rem;
	}

	.promo-row {
		color: var(--olive);
		font-weight: 700;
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

	.voucher-trigger {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		width: 100%;
		min-height: 54px;
		padding: 0.75rem 0.875rem;
		border: 1.5px solid var(--sand);
		border-radius: var(--radius-m);
		background: var(--card);
		color: var(--ink);
		font-family: inherit;
		text-align: left;
		cursor: pointer;
	}

	.voucher-trigger.is-applied {
		border-color: var(--olive);
		background: #f1f2ea;
		background: color-mix(in srgb, var(--olive) 8%, var(--card));
	}

	.voucher-icon {
		width: 1.375rem;
		height: 1.375rem;
		flex: none;
		color: var(--rust);
	}

	.voucher-trigger.is-applied .voucher-icon {
		color: var(--olive);
	}

	.voucher-main {
		flex: 1;
		display: grid;
		gap: 0.125rem;
	}

	.voucher-title {
		font-size: 0.9375rem;
		font-weight: 700;
	}

	.voucher-sub {
		font-size: 0.8125rem;
		color: var(--redup);
	}

	.voucher-arrow {
		width: 1.25rem;
		height: 1.25rem;
		flex: none;
		color: var(--redup);
	}

	.badge-avail {
		background: #f5e5dc;
		background: color-mix(in srgb, var(--rust) 12%, var(--card));
		color: var(--rust);
	}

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
		animation: modal-fade-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.voucher-modal {
		width: 100%;
		max-width: 27rem;
		max-height: 90vh;
		max-height: 90dvh;
		overflow-y: auto;
		background: var(--card);
		border-radius: var(--radius-m);
		padding: 1.25rem;
		display: grid;
		gap: 0.875rem;
		box-shadow: 0 18px 42px rgba(36, 23, 16, 0.22);
		transform-origin: bottom center;
		animation: modal-rise-in 250ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	@keyframes modal-fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes modal-rise-in {
		from {
			opacity: 0;
			transform: translateY(14px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	.voucher-modal h2 {
		margin: 0;
		font-size: 1.125rem;
	}

	.voucher-list {
		display: grid;
		gap: 0.75rem;
	}

	.voucher-option {
		position: relative;
		display: grid;
		grid-template-columns: 4.25rem 1fr auto;
		align-items: center;
		gap: 0.75rem;
		padding: 0.75rem;
		border: 1.5px solid var(--sand);
		border-radius: var(--radius-m);
		background: linear-gradient(135deg, var(--card) 0%, var(--paper) 100%);
		cursor: pointer;
		transition:
			border-color 220ms cubic-bezier(0.22, 1, 0.36, 1),
			background 220ms cubic-bezier(0.22, 1, 0.36, 1),
			box-shadow 220ms cubic-bezier(0.22, 1, 0.36, 1),
			transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.voucher-option:not(.is-disabled):active {
		transform: scale(0.96);
	}

	.voucher-option:not(.is-disabled):hover {
		border-color: #93946c;
		border-color: color-mix(in srgb, var(--olive) 55%, var(--sand));
	}

	.voucher-option.is-picked {
		border-color: var(--olive);
		background: #f1f2ea;
		background: color-mix(in srgb, var(--olive) 8%, var(--card));
		box-shadow: 0 6px 16px rgba(74, 90, 43, 0.14);
	}

	.voucher-option.is-disabled {
		opacity: 0.72;
		cursor: not-allowed;
		background: var(--paper);
	}

	.voucher-stub {
		position: relative;
		width: 4.25rem;
		height: 4.25rem;
		border-radius: calc(var(--radius-m) - 4px);
		display: grid;
		place-content: center;
		text-align: center;
		color: #fffaf3;
		background:
			radial-gradient(circle at 85% 15%, rgba(255, 255, 255, 0.24), transparent 55%),
			linear-gradient(145deg, var(--rust) 0%, #8d300f 100%);
		border-right: 2px dashed rgba(255, 250, 243, 0.55);
		box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2);
	}

	.voucher-stub.tone-olive {
		background:
			radial-gradient(circle at 85% 15%, rgba(255, 255, 255, 0.24), transparent 55%),
			linear-gradient(145deg, var(--olive) 0%, #3d4b24 100%);
	}

	.voucher-option.is-disabled .voucher-stub {
		filter: grayscale(0.45);
	}

	.voucher-stub-pct {
		font-size: 1.25rem;
		font-weight: 800;
		line-height: 1;
		letter-spacing: -0.02em;
	}

	.voucher-stub-tag {
		font-size: 0.5625rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		margin-top: 0.2rem;
		opacity: 0.92;
	}

	.voucher-option input {
		width: 1.125rem;
		height: 1.125rem;
		margin: 0;
		accent-color: var(--olive);
		cursor: inherit;
	}

	.voucher-option-body {
		display: grid;
		gap: 0.25rem;
		min-width: 0;
	}

	.voucher-option-top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem;
	}

	.voucher-option-top strong {
		font-size: 0.9375rem;
		line-height: 1.25;
	}

	.voucher-chip {
		display: inline-flex;
		align-items: center;
		padding: 0.125rem 0.45rem;
		border-radius: 999px;
		font-size: 0.6875rem;
		font-weight: 700;
		background: #ece0cd;
		background: color-mix(in srgb, var(--sand) 65%, var(--paper));
		color: var(--redup);
	}

	.voucher-chip.is-ready {
		background: #e6e7db;
		background: color-mix(in srgb, var(--olive) 14%, var(--card));
		color: var(--olive);
	}

	.voucher-desc {
		font-size: 0.8125rem;
		color: var(--redup);
		line-height: 1.35;
	}

	.voucher-saving {
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--olive);
	}

	.voucher-reason {
		font-size: 0.75rem;
		color: var(--rust);
		line-height: 1.35;
	}

	.voucher-modal-actions {
		display: flex;
		gap: 0.625rem;
	}

	.voucher-modal-actions > * {
		flex: 1;
	}

	.wa-otp-box {
		display: grid;
		gap: 0.5rem;
		padding: 0.75rem;
		border: 1px dashed var(--sand);
		border-radius: var(--radius-m);
		background: var(--paper);
	}

	.wa-otp-verified,
	.wa-otp-idle,
	.wa-otp-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.625rem;
		flex-wrap: wrap;
	}

	.wa-otp-row {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.5rem;
	}

	.wa-otp-hint {
		margin: 0;
		flex: 1;
		min-width: 11rem;
		font-size: 0.8125rem;
		color: var(--redup);
		line-height: 1.35;
	}

	.btn-otp,
	.btn-otp-outline {
		min-height: 44px;
		padding: 0 0.875rem;
		border-radius: var(--radius-m);
		font-family: inherit;
		font-size: 0.8125rem;
		font-weight: 700;
		cursor: pointer;
		white-space: nowrap;
		transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 200ms ease-out;
	}

	.btn-otp:active:not(:disabled),
	.btn-otp-outline:active:not(:disabled) {
		transform: scale(0.96);
	}

	.btn-otp {
		border: none;
		background: var(--olive);
		color: #fffaf3;
	}

	.btn-otp-outline {
		border: 1.5px solid var(--olive);
		background: var(--card);
		color: var(--olive);
	}

	.btn-otp:disabled,
	.btn-otp-outline:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.wa-otp-link {
		padding: 0;
		border: none;
		background: none;
		color: var(--rust);
		font-family: inherit;
		font-size: 0.8125rem;
		font-weight: 700;
		cursor: pointer;
		text-decoration: underline;
	}

	.wa-otp-link:disabled {
		opacity: 0.6;
		cursor: not-allowed;
		text-decoration: none;
	}

	.wa-otp-preview {
		font-size: 0.75rem;
		color: var(--olive);
	}

	.wa-otp-msg {
		margin: 0;
		font-size: 0.8125rem;
	}

	.wa-otp-msg.is-err {
		color: var(--rust);
		font-weight: 600;
	}

	.wa-otp-msg.is-ok {
		color: var(--olive);
		font-weight: 600;
	}
</style>
