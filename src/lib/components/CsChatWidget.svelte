<script lang="ts">
	import { tick } from 'svelte';
	import { focusDialog } from '#lib/focus-dialog';

	interface ChatMessage {
		role: 'user' | 'model';
		text: string;
	}

	const QUICK_PROMPTS = [
		'Varian paling laris?',
		'Jadwal kirim & COD?',
		'Manfaat kurma buat puasa?'
	];

	let open = $state(false);
	let sending = $state(false);
	let input = $state('');
	let errorMsg = $state('');
	let messages = $state<ChatMessage[]>([
		{
			role: 'model',
			text: 'Halo! Saya Asisten KURMAPLUS. Mau tanya varian kurma, stok, promo, atau jadwal kirim?'
		}
	]);
	let listEl = $state<HTMLDivElement | null>(null);

	async function scrollToBottom(): Promise<void> {
		await tick();
		if (listEl) {
			listEl.scrollTop = listEl.scrollHeight;
		}
	}

	function openChat(): void {
		open = true;
		void scrollToBottom();
	}

	function closeChat(): void {
		open = false;
	}

	async function sendQuestion(customText?: string): Promise<void> {
		const text = (customText ?? input).trim();
		if (!text || sending) return;
		if (text.length > 300) {
			errorMsg = 'Pertanyaan maksimal 300 karakter ya.';
			return;
		}

		errorMsg = '';
		if (!customText) input = '';
		const nextHistory: ChatMessage[] = [...messages, { role: 'user', text }];
		messages = nextHistory;
		sending = true;
		await scrollToBottom();

		try {
			const res = await fetch('/api/chat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ messages: nextHistory })
			});
			const payload = (await res.json()) as {
				ok?: boolean;
				reply?: string;
				message?: string;
			};
			if (!res.ok || !payload.ok || !payload.reply) {
				errorMsg = payload.message || 'Maaf, asisten sedang sibuk. Coba lagi sebentar ya.';
				return;
			}
			messages = [...nextHistory, { role: 'model', text: payload.reply }];
			await scrollToBottom();
		} catch {
			errorMsg = 'Koneksi terputus. Periksa jaringan Anda lalu coba lagi.';
		} finally {
			sending = false;
		}
	}

	function onFormSubmit(event: SubmitEvent): void {
		event.preventDefault();
		void sendQuestion();
	}
</script>

{#if !open}
	<button
		type="button"
		class="cs-fab"
		aria-label="Tanya Asisten KURMAPLUS"
		onclick={openChat}
	>
		<span class="cs-fab-dot" aria-hidden="true"></span>
		<svg class="cs-fab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
		</svg>
		<span>Tanya KURMAPLUS</span>
	</button>
{:else}
	<div
		class="cs-backdrop"
		role="dialog"
		aria-modal="true"
		aria-labelledby="cs-chat-title"
		tabindex="-1"
		use:focusDialog
		onclick={closeChat}
		onkeydown={(e) => e.key === 'Escape' && closeChat()}
	>
		<div class="cs-panel" role="presentation" onclick={(e) => e.stopPropagation()}>
			<header class="cs-head">
				<div class="cs-head-brand">
					<span class="cs-avatar" aria-hidden="true">K</span>
					<div>
						<h2 id="cs-chat-title">Asisten KURMAPLUS</h2>
						<p class="cs-status">
							<span class="cs-status-dot" aria-hidden="true"></span>
							Siap bantu 24 jam
						</p>
					</div>
				</div>
				<div class="cs-head-actions">
					<a
						class="cs-wa-link"
						href="https://wa.me/6281287350024"
						target="_blank"
						rel="noopener noreferrer"
					>
						WhatsApp
					</a>
					<button
						type="button"
						class="cs-close"
						aria-label="Tutup chat"
						onclick={closeChat}
					>
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
							<path d="M18 6 6 18M6 6l12 12" />
						</svg>
					</button>
				</div>
			</header>

			<div class="cs-messages" bind:this={listEl}>
				{#each messages as msg, i (i)}
					<div class="cs-row" class:is-user={msg.role === 'user'}>
						<div class="cs-bubble" class:is-user={msg.role === 'user'}>
							{msg.text}
						</div>
					</div>
				{/each}
				{#if sending}
					<div class="cs-row">
						<div class="cs-bubble cs-typing" aria-label="Sedang mengetik">
							<span></span><span></span><span></span>
						</div>
					</div>
				{/if}
			</div>

			{#if messages.length <= 2}
				<div class="cs-quick" aria-label="Pertanyaan cepat">
					{#each QUICK_PROMPTS as prompt (prompt)}
						<button
							type="button"
							class="cs-chip"
							disabled={sending}
							onclick={() => sendQuestion(prompt)}
						>
							{prompt}
						</button>
					{/each}
				</div>
			{/if}

			{#if errorMsg}
				<p class="cs-err" role="alert">{errorMsg}</p>
			{/if}

			<form class="cs-form" onsubmit={onFormSubmit}>
				<div class="cs-input-wrap">
					<label class="sr-only" for="cs-chat-input">Tulis pertanyaan</label>
					<input
						id="cs-chat-input"
						type="text"
						maxlength="300"
						placeholder="Tanya produk, ongkir, atau promo…"
						bind:value={input}
						disabled={sending}
					/>
					<button
						type="submit"
						class="cs-send"
						aria-label="Kirim pertanyaan"
						disabled={sending || !input.trim()}
					>
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<path d="M12 19V5M5 12l7-7 7 7" />
						</svg>
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}

<style>
	.cs-fab {
		position: fixed;
		right: 1rem;
		bottom: 5.5rem;
		z-index: 45;
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 44px;
		padding: 0.55rem 1rem;
		border: 1px solid rgba(255, 250, 242, 0.28);
		border-radius: 999px;
		background: linear-gradient(145deg, #4a5a2b 0%, #3a4721 100%);
		color: #fffdf8;
		font-family: inherit;
		font-size: 0.8125rem;
		font-weight: 700;
		letter-spacing: 0.01em;
		cursor: pointer;
		box-shadow:
			0 10px 26px rgba(36, 23, 16, 0.24),
			inset 0 1px 0 rgba(255, 255, 255, 0.18);
		transition: transform 150ms ease, box-shadow 150ms ease;
	}

	.cs-fab:hover {
		transform: translateY(-1px);
		box-shadow:
			0 14px 30px rgba(36, 23, 16, 0.28),
			inset 0 1px 0 rgba(255, 255, 255, 0.24);
	}

	.cs-fab:active {
		transform: scale(0.97);
	}

	.cs-fab-dot {
		width: 0.45rem;
		height: 0.45rem;
		border-radius: 999px;
		background: #b8e986;
		box-shadow: 0 0 0 3px rgba(184, 233, 134, 0.24);
	}

	.cs-fab-icon {
		width: 1.0625rem;
		height: 1.0625rem;
		flex: none;
	}

	.cs-backdrop {
		position: fixed;
		inset: 0;
		z-index: 95;
		background: rgba(36, 23, 16, 0.46);
		-webkit-backdrop-filter: blur(4px);
		backdrop-filter: blur(4px);
		display: flex;
		align-items: flex-end;
		justify-content: center;
		padding: 0.75rem;
	}

	.cs-panel {
		width: 100%;
		max-width: 25.5rem;
		max-height: 78vh;
		max-height: 78dvh;
		background: #fffdf8;
		border: 1px solid #dfd1ba;
		border-radius: 22px;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		box-shadow: 0 22px 54px rgba(36, 23, 16, 0.28);
	}

	.cs-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.875rem 1rem;
		background: linear-gradient(135deg, #2b1d14 0%, #3d291c 100%);
		color: #fffdf8;
	}

	.cs-head-brand {
		display: flex;
		align-items: center;
		gap: 0.6875rem;
		min-width: 0;
	}

	.cs-avatar {
		width: 2.25rem;
		height: 2.25rem;
		flex: none;
		border-radius: 999px;
		display: grid;
		place-items: center;
		background: #4a5a2b;
		border: 1.5px solid rgba(255, 250, 242, 0.28);
		color: #fffdf8;
		font-family: 'Young Serif', Georgia, serif;
		font-size: 1rem;
	}

	.cs-head h2 {
		margin: 0;
		font-family: 'Young Serif', Georgia, serif;
		font-size: 0.9375rem;
		font-weight: 400;
		line-height: 1.2;
		color: #fffdf8;
	}

	.cs-status {
		margin: 0.15rem 0 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.71875rem;
		color: rgba(255, 250, 242, 0.82);
	}

	.cs-status-dot {
		width: 0.4rem;
		height: 0.4rem;
		border-radius: 999px;
		background: #a5df6b;
	}

	.cs-head-actions {
		display: flex;
		align-items: center;
		gap: 0.4375rem;
	}

	.cs-wa-link {
		padding: 0.3125rem 0.6875rem;
		border-radius: 999px;
		background: rgba(255, 250, 242, 0.14);
		border: 1px solid rgba(255, 250, 242, 0.22);
		color: #fffdf8;
		font-size: 0.75rem;
		font-weight: 700;
		text-decoration: none;
	}

	.cs-wa-link:hover {
		background: rgba(255, 250, 242, 0.22);
	}

	.cs-close {
		width: 32px;
		height: 32px;
		padding: 0;
		border: none;
		border-radius: 999px;
		display: grid;
		place-items: center;
		background: rgba(255, 250, 242, 0.14);
		color: #fffdf8;
		cursor: pointer;
	}

	.cs-close svg {
		width: 1rem;
		height: 1rem;
	}

	.cs-messages {
		flex: 1;
		overflow-y: auto;
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.625rem;
		background: #f6efe2;
	}

	.cs-row {
		display: flex;
		justify-content: flex-start;
	}

	.cs-row.is-user {
		justify-content: flex-end;
	}

	.cs-bubble {
		max-width: 84%;
		padding: 0.6875rem 0.875rem;
		border-radius: 18px 18px 18px 5px;
		background: #fffdf8;
		border: 1px solid #e6d9c3;
		color: #241710;
		font-size: 0.875rem;
		line-height: 1.48;
		white-space: pre-wrap;
		box-shadow: 0 2px 6px rgba(36, 23, 16, 0.05);
	}

	.cs-bubble.is-user {
		border-radius: 18px 18px 5px 18px;
		background: linear-gradient(145deg, #ab3710 0%, #922e0d 100%);
		border-color: #922e0d;
		color: #fffdf8;
		box-shadow: 0 4px 12px rgba(171, 55, 16, 0.2);
	}

	.cs-typing {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.75rem 0.95rem;
	}

	.cs-typing span {
		width: 0.42rem;
		height: 0.42rem;
		border-radius: 999px;
		background: #877e78;
		animation: cs-bounce 1.1s infinite ease-in-out;
	}

	.cs-typing span:nth-child(2) {
		animation-delay: 0.16s;
	}

	.cs-typing span:nth-child(3) {
		animation-delay: 0.32s;
	}

	@keyframes cs-bounce {
		0%, 80%, 100% {
			opacity: 0.35;
			transform: translateY(0);
		}
		40% {
			opacity: 1;
			transform: translateY(-3px);
		}
	}

	.cs-quick {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		padding: 0.625rem 0.875rem;
		background: #fffdf8;
		border-top: 1px solid #eadec9;
	}

	.cs-chip {
		padding: 0.375rem 0.75rem;
		border: 1px solid #dfd1ba;
		border-radius: 999px;
		background: #f6efe2;
		color: #241710;
		font-family: inherit;
		font-size: 0.75rem;
		font-weight: 600;
		cursor: pointer;
		transition: border-color 140ms ease, background 140ms ease;
	}

	.cs-chip:hover:not(:disabled) {
		border-color: #4a5a2b;
		background: #eef1e5;
	}

	.cs-err {
		margin: 0;
		padding: 0.4375rem 0.875rem;
		background: #f7ece8;
		color: #9b2c2c;
		font-size: 0.75rem;
		font-weight: 600;
	}

	.cs-form {
		padding: 0.625rem 0.75rem calc(0.625rem + env(safe-area-inset-bottom));
		background: #fffdf8;
		border-top: 1px solid #eadec9;
	}

	.cs-input-wrap {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0.25rem 0.25rem 0.25rem 0.875rem;
		border: 1.5px solid #e2d4bd;
		border-radius: 999px;
		background: #f6efe2;
		transition: border-color 140ms ease, background 140ms ease;
	}

	.cs-input-wrap:focus-within {
		border-color: #4a5a2b;
		background: #fffdf8;
	}

	.cs-input-wrap input {
		flex: 1;
		min-width: 0;
		min-height: 36px;
		border: none;
		background: transparent;
		color: #241710;
		font-family: inherit;
		font-size: 0.875rem;
		outline: none;
	}

	.cs-send {
		width: 36px;
		height: 36px;
		flex: none;
		padding: 0;
		border: none;
		border-radius: 999px;
		display: grid;
		place-items: center;
		background: #4a5a2b;
		color: #fffdf8;
		cursor: pointer;
		transition: opacity 140ms ease, transform 120ms ease;
	}

	.cs-send svg {
		width: 1rem;
		height: 1rem;
	}

	.cs-send:active:not(:disabled) {
		transform: scale(0.94);
	}

	.cs-send:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	@media (min-width: 768px) {
		.cs-fab {
			bottom: 1.5rem;
			right: 1.5rem;
		}
		.cs-backdrop {
			justify-content: flex-end;
			padding: 1.5rem;
		}
	}
</style>
