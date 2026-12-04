// Keranjang tersimpan di perangkat (FR-03): runes Svelte 5 + localStorage
// dengan try/catch. Server selalu memvalidasi ulang harga dan stok.

export interface CartItem {
  productId: number;
  qty: number;
}

const STORAGE_KEY = "kurmaplus-cart";
export const CART_STORAGE_KEY = STORAGE_KEY;

function sanitizeItems(parsed: unknown): CartItem[] | null {
  if (!Array.isArray(parsed)) {
    return null;
  }
  const items = parsed.filter(
    (item): item is CartItem =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as CartItem).productId === "number" &&
      typeof (item as CartItem).qty === "number",
  );
  return items.length > 0 ? items : null;
}

function readStorage(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return sanitizeItems(JSON.parse(raw || "null")) ?? [];
  } catch {
    return [];
  }
}

function writeStorage(items: CartItem[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* penyimpanan penuh atau ditolak: keranjang tetap hidup di memori */
  }
}

class CartState {
  items = $state<CartItem[]>([]);
  #hydrated = false;

  hydrate(): void {
    if (!this.#hydrated && typeof window !== "undefined") {
      this.sync();
    }
  }

  /** Sinkronkan state reaktif dengan localStorage (dipakai saat navigasi Back/bfcache/tab lain). */
  sync(): void {
    if (typeof window === "undefined") {
      return;
    }
    const next = readStorage();
    const unchanged =
      next.length === this.items.length &&
      next.every(
        (item, index) =>
          item.productId === this.items[index].productId && item.qty === this.items[index].qty,
      );
    if (!unchanged) {
      this.items = next;
    }
    this.#hydrated = true;
  }

  setItems(items: CartItem[]): void {
    this.items = items;
    writeStorage(items);
  }

  add(productId: number, qty: number): void {
    clearSubmittedFlag();
    const existing = this.items.find((item) => item.productId === productId);
    if (existing) {
      // Item yang sudah ada: jumlah bertambah, posisi tetap.
      existing.qty = Math.min(99, existing.qty + qty);
    } else {
      // Item baru tampil paling atas (keranjang modern: terbaru di atas).
      this.items.unshift({ productId, qty });
    }
    this.setItems([...this.items]);
  }

  setQty(productId: number, qty: number): void {
    clearSubmittedFlag();
    if (qty < 1) {
      this.remove(productId);
      return;
    }
    const existing = this.items.find((item) => item.productId === productId);
    if (existing) {
      existing.qty = Math.min(99, qty);
      this.setItems([...this.items]);
    }
  }

  remove(productId: number): void {
    this.setItems(this.items.filter((item) => item.productId !== productId));
  }

  redeemPurchased(purchased: CartItem[]): void {
    // Item yang sudah dibeli dikeluarkan dari keranjang (cegah terbeli dua kali).
    const remaining = this.items
      .map((item) => {
        const bought = purchased
          .filter((entry) => entry.productId === item.productId)
          .reduce((sum, entry) => sum + entry.qty, 0);
        return { productId: item.productId, qty: item.qty - bought };
      })
      .filter((item) => item.qty > 0);
    this.setItems(remaining);
  }

  clear(): void {
    this.setItems([]);
  }

  get count(): number {
    return this.items.reduce((sum, item) => sum + item.qty, 0);
  }
}

export const cart = new CartState();

// Pembelian langsung (tombol "Beli langsung"): daftar item terpisah dari
// keranjang, dipakai untuk satu kali checkout lalu dibuang.
const DIRECT_KEY = "kurmaplus-direct-buy";
const BACKUP_KEY = "kurma-cart-backup";
export const CHECKOUT_SUBMITTED_KEY = "kurma-checkout-submitted";
export const CHECKOUT_DRAFT_KEY = "kurma-checkout-draft";

export function readDirectBuy(): CartItem[] | null {
  try {
    if (typeof window === "undefined") {
      return null;
    }
    return sanitizeItems(JSON.parse(window.sessionStorage.getItem(DIRECT_KEY) ?? "null"));
  } catch {
    return null;
  }
}

function clearSubmittedFlag(): void {
  try {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(CHECKOUT_SUBMITTED_KEY);
    }
  } catch {
    /* abaikan */
  }
}

export function setDirectBuy(items: CartItem[]): void {
  clearSubmittedFlag();
  try {
    window.sessionStorage.setItem(DIRECT_KEY, JSON.stringify(items));
  } catch {
    /* penyimpanan ditolak: checkout akan memakai isi keranjang */
  }
}

export function clearDirectBuy(): void {
  try {
    window.sessionStorage.removeItem(DIRECT_KEY);
  } catch {
    /* tidak ada yang perlu dilakukan */
  }
}

export function backupCart(items: CartItem[]): void {
  try {
    window.sessionStorage.setItem(BACKUP_KEY, JSON.stringify(items));
  } catch {
    /* tanpa cadangan: pemulihan tidak tersedia */
  }
}

export function commitPurchased(purchased: CartItem[]): void {
  // Potong keranjang langsung ke penyimpanan TANPA memicu render. Dipakai saat
  // formulir checkout dikirim (navigasi penuh): mutasi state reaktif di tengah
  // submit membuat form terlepas dari DOM dan dibatalkan browser
  // ("form is not connected"). Semantik sama dengan CartState.redeemPurchased;
  // halaman berikutnya membaca hasilnya saat hidrasi.
  const remaining = readStorage()
    .map((item) => {
      const bought = purchased
        .filter((entry) => entry.productId === item.productId)
        .reduce((sum, entry) => sum + entry.qty, 0);
      return { productId: item.productId, qty: item.qty - bought };
    })
    .filter((item) => item.qty > 0);
  writeStorage(remaining);
}

export function restoreCartBackup(): void {
  try {
    const raw = window.sessionStorage.getItem(BACKUP_KEY);
    if (!raw) {
      return;
    }
    window.sessionStorage.removeItem(BACKUP_KEY);
    const items = sanitizeItems(JSON.parse(raw));
    if (items) {
      cart.setItems(items);
    }
  } catch {
    /* abaikan */
  }
}

export function clearCheckoutSession(): void {
  clearDirectBuy();
  try {
    window.sessionStorage.removeItem(BACKUP_KEY);
    window.sessionStorage.removeItem(CHECKOUT_SUBMITTED_KEY);
    window.sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
  } catch {
    /* abaikan */
  }
}
