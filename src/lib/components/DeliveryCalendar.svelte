<script lang="ts">
	import { formatDateId } from '#lib/format';
	import type { DeliveryOption } from '#lib/server/schedule';

	interface Props {
		options: DeliveryOption[];
		closedDates?: string[];
		value: string;
		onSelect: (date: string) => void;
		labelledby?: string;
	}

	let { options, closedDates = [], value, onSelect, labelledby }: Props = $props();

	const WEEKDAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;
	const monthFormatter = new Intl.DateTimeFormat('id-ID', {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	});

	function formatMonthTitle(ym: string): string {
		const [y, m] = ym.split('-').map(Number);
		return monthFormatter.format(new Date(Date.UTC(y, m - 1, 1)));
	}

	const optionMap = $derived(new Map(options.map((option) => [option.date, option])));
	const closedSet = $derived(new Set(closedDates));

	// Kumpulkan daftar bulan YYYY-MM dari pilihan yang tersedia (dan tanggal libur di jendela).
	const months = $derived.by(() => {
		const found = new Set<string>();
		for (const option of options) {
			found.add(option.date.slice(0, 7));
		}
		if (found.size === 0) {
			const now = new Date(Date.now() + 7 * 3_600_000);
			const y = now.getUTCFullYear();
			const m = String(now.getUTCMonth() + 1).padStart(2, '0');
			found.add(`${y}-${m}`);
		}
		return [...found].sort();
	});

	let activeMonth = $state('');

	$effect(() => {
		if (value && months.includes(value.slice(0, 7))) {
			activeMonth = value.slice(0, 7);
			return;
		}
		if (!months.includes(activeMonth)) {
			activeMonth = months[0] ?? '';
		}
	});

	const monthIndex = $derived(Math.max(0, months.indexOf(activeMonth)));
	const currentMonth = $derived(months[monthIndex] ?? months[0] ?? '');

	interface CalendarCell {
		key: string;
		day: number | null;
		iso: string;
		status: 'empty' | 'available' | 'selected' | 'full' | 'closed' | 'disabled';
		label: string;
	}

	const cells = $derived.by((): CalendarCell[] => {
		if (!currentMonth) return [];
		const [year, month] = currentMonth.split('-').map(Number);
		const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
		const leadingBlanks = (firstWeekday + 6) % 7; // Senin = 0 .. Minggu = 6
		const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
		const mm = String(month).padStart(2, '0');

		const grid: CalendarCell[] = [];
		for (let i = 0; i < leadingBlanks; i++) {
			grid.push({ key: `pad-${i}`, day: null, iso: '', status: 'empty', label: '' });
		}
		for (let day = 1; day <= daysInMonth; day++) {
			const dd = String(day).padStart(2, '0');
			const iso = `${year}-${mm}-${dd}`;
			const option = optionMap.get(iso);
			const isClosed = closedSet.has(iso);

			let status: CalendarCell['status'] = 'disabled';
			let suffix = 'tidak tersedia';
			if (isClosed) {
				status = 'closed';
				suffix = 'toko libur';
			} else if (option?.isFull) {
				status = 'full';
				suffix = 'kuota penuh';
			} else if (option) {
				status = value === iso ? 'selected' : 'available';
				suffix = status === 'selected' ? 'terpilih' : 'tersedia';
			}

			grid.push({
				key: iso,
				day,
				iso,
				status,
				label: `${formatDateId(iso)}, ${suffix}`
			});
		}
		return grid;
	});

	function prevMonth(): void {
		if (monthIndex > 0) {
			activeMonth = months[monthIndex - 1];
		}
	}

	function nextMonth(): void {
		if (monthIndex < months.length - 1) {
			activeMonth = months[monthIndex + 1];
		}
	}
</script>

<div class="cal" role="group" aria-labelledby={labelledby}>
	<div class="cal-head">
		<button
			type="button"
			class="cal-nav"
			onclick={prevMonth}
			disabled={monthIndex <= 0}
			aria-label="Bulan sebelumnya"
		>
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
				<path d="M15 18l-6-6 6-6" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</button>
		<p class="cal-title">{currentMonth ? formatMonthTitle(currentMonth) : ''}</p>
		<button
			type="button"
			class="cal-nav"
			onclick={nextMonth}
			disabled={monthIndex >= months.length - 1}
			aria-label="Bulan berikutnya"
		>
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
				<path d="M9 18l6-6-6-6" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</button>
	</div>

	<div class="cal-weekdays" aria-hidden="true">
		{#each WEEKDAY_HEADERS as wd, idx (wd)}
			<span class:is-weekend={idx >= 5}>{wd}</span>
		{/each}
	</div>

	<div class="cal-grid">
		{#each cells as cell (cell.key)}
			{#if cell.status === 'empty' || cell.day === null}
				<span class="cal-pad" aria-hidden="true"></span>
			{:else}
				<button
					type="button"
					class="cal-day"
					class:is-available={cell.status === 'available'}
					class:is-selected={cell.status === 'selected'}
					class:is-full={cell.status === 'full'}
					class:is-closed={cell.status === 'closed'}
					class:is-disabled={cell.status === 'disabled'}
					disabled={cell.status !== 'available' && cell.status !== 'selected'}
					aria-pressed={cell.status === 'selected'}
					aria-label={cell.label}
					onclick={() => onSelect(cell.iso)}
				>
					<span class="cal-num">{cell.day}</span>
					{#if cell.status === 'full'}
						<span class="cal-tag">Penuh</span>
					{:else if cell.status === 'closed'}
						<span class="cal-tag">Libur</span>
					{/if}
				</button>
			{/if}
		{/each}
	</div>

	<div class="cal-selected" aria-live="polite">
		<svg class="cal-selected-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<path
				d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zM9 14H7v-2h2v2zm4 0h-2v-2h2v2zm4 0h-2v-2h2v2z"
			/>
		</svg>
		{#if value}
			<span>Dipilih: <strong>{formatDateId(value)}</strong></span>
		{:else}
			<span class="cal-placeholder">Pilih tanggal aktif di kalender</span>
		{/if}
	</div>

	<div class="cal-legend" aria-hidden="true">
		<span class="leg-item"><span class="leg-dot leg-avail"></span>Tersedia</span>
		<span class="leg-item"><span class="leg-dot leg-sel"></span>Dipilih</span>
		<span class="leg-item"><span class="leg-dot leg-full"></span>Penuh / Libur</span>
	</div>
</div>

<style>
	.cal {
		background: var(--card);
		border: 1px solid var(--sand);
		border-radius: var(--radius-m);
		padding: 0.75rem;
	}

	.cal-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.625rem;
	}

	.cal-title {
		margin: 0;
		font-family: 'Sora', system-ui, sans-serif;
		font-weight: 700;
		font-size: 1.0625rem;
		color: var(--ink);
		text-transform: capitalize;
	}

	.cal-nav {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 1px solid var(--sand);
		border-radius: var(--radius-s);
		background: var(--paper);
		color: var(--ink);
		cursor: pointer;
		transition:
			background-color 140ms ease-out,
			border-color 140ms ease-out;
	}

	.cal-nav svg {
		width: 1.125rem;
		height: 1.125rem;
	}

	.cal-nav:hover:not(:disabled) {
		border-color: var(--rust);
		background: #eedfd0;
		background: color-mix(in srgb, var(--rust) 8%, var(--paper));
	}

	.cal-nav:disabled {
		opacity: 0.35;
		cursor: not-allowed;
	}

	.cal-weekdays {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 0.25rem;
		margin-bottom: 0.25rem;
		text-align: center;
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--redup);
	}

	.cal-weekdays .is-weekend {
		color: var(--rust);
	}

	.cal-grid {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 0.25rem;
	}

	.cal-pad {
		min-height: 44px;
	}

	.cal-day {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		padding: 0.25rem 0.125rem;
		border: 1px solid transparent;
		border-radius: var(--radius-s);
		background: transparent;
		color: var(--ink);
		font-family: inherit;
		font-variant-numeric: tabular-nums;
		line-height: 1.15;
		cursor: pointer;
		transition:
			background-color 140ms ease-out,
			border-color 140ms ease-out,
			color 140ms ease-out;
	}

	.cal-num {
		font-size: 0.9375rem;
		font-weight: 700;
	}

	.cal-tag {
		font-size: 0.5625rem;
		font-weight: 700;
		letter-spacing: 0.01em;
		margin-top: 0.125rem;
	}

	.cal-day.is-available {
		background: var(--paper);
		border-color: var(--sand);
	}

	.cal-day.is-available:hover {
		border-color: var(--rust);
		background: #eddbcb;
		background: color-mix(in srgb, var(--rust) 10%, var(--paper));
	}

	.cal-day.is-selected {
		background: var(--rust);
		border-color: var(--rust);
		color: var(--card);
	}

	.cal-day.is-full,
	.cal-day.is-closed {
		background: #f4eee1;
		background: color-mix(in srgb, var(--sand) 45%, var(--card));
		border-color: var(--sand);
		color: var(--redup);
		cursor: not-allowed;
	}

	.cal-day.is-full .cal-num {
		text-decoration: line-through;
	}

	.cal-day.is-disabled {
		color: var(--redup-lemah);
		opacity: 0.45;
		cursor: default;
	}

	.cal-day:focus-visible,
	.cal-nav:focus-visible {
		outline: 2px solid var(--rust);
		outline-offset: 2px;
	}

	.cal-selected {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.75rem;
		padding: 0.625rem 0.75rem;
		border-radius: var(--radius-s);
		background: var(--paper);
		font-size: 0.875rem;
		color: var(--ink);
	}

	.cal-selected-icon {
		width: 1rem;
		height: 1rem;
		flex: none;
		color: var(--rust);
	}

	.cal-placeholder {
		color: var(--redup);
	}

	.cal-legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-top: 0.5rem;
		font-size: 0.75rem;
		color: var(--redup);
	}

	.leg-item {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
	}

	.leg-dot {
		width: 0.75rem;
		height: 0.75rem;
		border-radius: 0.25rem;
		border: 1px solid var(--sand);
	}

	.leg-avail {
		background: var(--paper);
	}

	.leg-sel {
		background: var(--rust);
		border-color: var(--rust);
	}

	.leg-full {
		background: #f2eadb;
		background: color-mix(in srgb, var(--sand) 55%, var(--card));
	}
</style>
