import { beforeEach, describe, expect, it } from "vitest";
import {
  CART_STORAGE_KEY,
  CHECKOUT_DRAFT_KEY,
  CHECKOUT_SUBMITTED_KEY,
  cart,
  clearCheckoutSession,
  commitPurchased,
  readDirectBuy,
  setDirectBuy,
} from "./cart.svelte";

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe("cart sync & checkout session", () => {
  beforeEach(() => {
    const local = makeMemoryStorage();
    const session = makeMemoryStorage();
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: local, sessionStorage: session },
      configurable: true,
      writable: true,
    });
    cart.clear();
  });

  it("sync() selalu menyelaraskan state memori dengan localStorage (aman untuk bfcache/Back)", () => {
    expect(cart.count).toBe(0);
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([{ productId: 1, qty: 2 }]));

    // hydrate() yang sudah berjalan tidak membaca ulang jika sebelumnya terhidrasi,
    // sedangkan sync() selalu menyamakan dengan isi storage terbaru.
    cart.hydrate();
    expect(cart.count).toBe(2);

    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([{ productId: 1, qty: 4 }]));
    cart.hydrate();
    expect(cart.count).toBe(2);

    cart.sync();
    expect(cart.count).toBe(4);
  });

  it("commitPurchased() menghapus item dibeli dan clearCheckoutSession() membersihkan sisa form/direct-buy", () => {
    cart.setItems([
      { productId: 1, qty: 2 },
      { productId: 2, qty: 1 },
    ]);
    setDirectBuy([{ productId: 3, qty: 1 }]);
    window.sessionStorage.setItem(CHECKOUT_SUBMITTED_KEY, "1");
    window.sessionStorage.setItem(CHECKOUT_DRAFT_KEY, '{"name":"Budi"}');

    commitPurchased([{ productId: 1, qty: 2 }]);
    cart.sync();
    expect(cart.items).toEqual([{ productId: 2, qty: 1 }]);

    clearCheckoutSession();
    expect(readDirectBuy()).toBeNull();
    expect(window.sessionStorage.getItem(CHECKOUT_SUBMITTED_KEY)).toBeNull();
    expect(window.sessionStorage.getItem(CHECKOUT_DRAFT_KEY)).toBeNull();
  });
});
