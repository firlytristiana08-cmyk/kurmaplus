import { describe, expect, it } from "vitest";
import {
  bundlingConfigFromSettings,
  bundlingLabelOf,
  calculateBundlingDiscount,
  calculateFirstOrderDiscount,
  dokuLineItemsWithDiscount,
  isBundlingEligible,
  promoConfigFromSettings,
  promoLabelOf,
} from "./promo";

describe("promo pemesan pertama", () => {
  it("nonaktif bila sakelar mati atau batas maksimal masih 0", () => {
    expect(
      promoConfigFromSettings({
        first_order_promo_enabled: "0",
        first_order_promo_percent: "50",
        first_order_promo_max_idr: "15000",
      }).enabled,
    ).toBe(false);

    expect(
      promoConfigFromSettings({
        first_order_promo_enabled: "1",
        first_order_promo_percent: "50",
        first_order_promo_max_idr: "0",
      }).enabled,
    ).toBe(false);
  });

  it("menghitung diskon % dengan batas potongan maksimal dan minimal belanja default Rp90.000", () => {
    const config = promoConfigFromSettings({
      first_order_promo_enabled: "1",
      first_order_promo_percent: "50",
      first_order_promo_max_idr: "25000",
    });
    expect(config.enabled).toBe(true);
    expect(config.minSubtotalIdr).toBe(90_000);
    expect(calculateFirstOrderDiscount(45_000, config)).toBe(0);
    expect(calculateFirstOrderDiscount(89_999, config)).toBe(0);
    expect(calculateFirstOrderDiscount(90_000, config)).toBe(25_000);
    expect(calculateFirstOrderDiscount(180_000, config)).toBe(25_000);
    expect(promoLabelOf(config)).toContain("50%");

    const noMinConfig = promoConfigFromSettings({
      first_order_promo_enabled: "1",
      first_order_promo_min_subtotal_idr: "0",
      first_order_promo_percent: "50",
      first_order_promo_max_idr: "15000",
    });
    expect(calculateFirstOrderDiscount(20_000, noMinConfig)).toBe(10_000);
    expect(calculateFirstOrderDiscount(35_000, noMinConfig)).toBe(15_000);
  });

  it("menyesuaikan line_items DOKU agar total sama dengan total setelah diskon", () => {
    const adjusted = dokuLineItemsWithDiscount(
      [
        { name: "Kurma Sukari 1 kg", quantity: 1, price: 65_000 },
        { name: "Algeria Madu 1 kg", quantity: 1, price: 35_000 },
      ],
      15_000,
      85_000,
    );
    const sum = adjusted.reduce((acc, item) => acc + item.price * item.quantity, 0);
    expect(sum).toBe(85_000);
    expect(adjusted.every((item) => item.price > 0)).toBe(true);
  });
});

describe("promo bundling", () => {
  it("nonaktif bila sakelar mati atau batas maksimal masih 0", () => {
    expect(
      bundlingConfigFromSettings({
        bundling_promo_enabled: "0",
        bundling_promo_min_subtotal_idr: "150000",
        bundling_promo_percent: "10",
        bundling_promo_max_idr: "20000",
      }).enabled,
    ).toBe(false);

    expect(
      bundlingConfigFromSettings({
        bundling_promo_enabled: "1",
        bundling_promo_min_subtotal_idr: "150000",
        bundling_promo_percent: "10",
        bundling_promo_max_idr: "0",
      }).enabled,
    ).toBe(false);
  });

  it("wajib minimal 150rb dan minimal 2 varian produk berbeda", () => {
    const config = bundlingConfigFromSettings({
      bundling_promo_enabled: "1",
      bundling_promo_min_subtotal_idr: "150000",
      bundling_promo_percent: "10",
      bundling_promo_max_idr: "20000",
    });
    expect(config.enabled).toBe(true);

    // 1 varian saja walau >= 150rb -> ditolak
    expect(isBundlingEligible([{ productId: 1, weightGrams: 1000 }], 195_000, config)).toEqual({
      eligible: false,
      reason: "different_variants",
    });

    // 2 varian produk berbeda tapi subtotal < 150rb -> ditolak
    expect(
      isBundlingEligible(
        [
          { productId: 1, weightGrams: 500 },
          { productId: 2, weightGrams: 1000 },
        ],
        100_000,
        config,
      ),
    ).toEqual({
      eligible: false,
      reason: "min_subtotal",
    });

    // 2 produk berbeda dengan gramasi sama (sama-sama 1000g) & >= 150rb -> lolos
    expect(
      isBundlingEligible(
        [
          { productId: 1, weightGrams: 1000 },
          { productId: 2, weightGrams: 1000 },
        ],
        160_000,
        config,
      ),
    ).toEqual({ eligible: true });

    // 2 varian beda gramasi dan subtotal >= 150rb -> lolos
    expect(
      isBundlingEligible(
        [
          { productId: 1, weightGrams: 500 },
          { productId: 3, weightGrams: 1000 },
        ],
        150_000,
        config,
      ),
    ).toEqual({ eligible: true });
    expect(calculateBundlingDiscount(150_000, config)).toBe(15_000);
    expect(calculateBundlingDiscount(250_000, config)).toBe(20_000);
    expect(bundlingLabelOf(config)).toContain("Promo Bundling");
  });
});
