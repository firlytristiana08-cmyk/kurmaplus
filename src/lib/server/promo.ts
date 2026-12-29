import { formatRupiah } from "#lib/format";

export interface FirstOrderPromoConfig {
  enabled: boolean;
  minSubtotalIdr: number;
  percent: number;
  maxDiscountIdr: number;
}

export interface BundlingPromoConfig {
  enabled: boolean;
  minSubtotalIdr: number;
  percent: number;
  maxDiscountIdr: number;
}

export interface PromoEligibilityResult {
  eligible: boolean;
  reason?: "disabled" | "email" | "phone" | "device" | "ip";
}

export interface BundlingEligibilityResult {
  eligible: boolean;
  reason?: "disabled" | "min_subtotal" | "different_variants";
}

function parsePercent(raw: string | undefined, fallback: string): number {
  const n = Number(raw ?? fallback);
  return Number.isInteger(n) && n >= 1 && n <= 90 ? n : 0;
}

function parseNonNegativeInt(raw: string | undefined, fallback: string): number {
  const n = Number(raw ?? fallback);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

export function promoConfigFromSettings(settings: Record<string, string>): FirstOrderPromoConfig {
  const enabled = settings.first_order_promo_enabled === "1";
  const minSubtotalIdr = parseNonNegativeInt(settings.first_order_promo_min_subtotal_idr, "90000");
  const percent = parsePercent(settings.first_order_promo_percent, "50");
  const maxDiscountIdr = parseNonNegativeInt(settings.first_order_promo_max_idr, "0");
  return {
    enabled: enabled && percent > 0 && maxDiscountIdr > 0,
    minSubtotalIdr,
    percent,
    maxDiscountIdr,
  };
}

export function bundlingConfigFromSettings(settings: Record<string, string>): BundlingPromoConfig {
  const enabled = settings.bundling_promo_enabled === "1";
  const minSubtotalIdr = parseNonNegativeInt(settings.bundling_promo_min_subtotal_idr, "150000");
  const percent = parsePercent(settings.bundling_promo_percent, "10");
  const maxDiscountIdr = parseNonNegativeInt(settings.bundling_promo_max_idr, "0");
  return {
    enabled: enabled && minSubtotalIdr > 0 && percent > 0 && maxDiscountIdr > 0,
    minSubtotalIdr,
    percent,
    maxDiscountIdr,
  };
}

function calculateCappedDiscount(
  subtotalIdr: number,
  percent: number,
  maxDiscountIdr: number,
): number {
  if (percent <= 0 || maxDiscountIdr <= 0 || subtotalIdr <= 0) {
    return 0;
  }
  const raw = Math.floor((subtotalIdr * percent) / 100);
  return Math.max(0, Math.min(raw, maxDiscountIdr, subtotalIdr));
}

export function calculateFirstOrderDiscount(
  subtotalIdr: number,
  config: FirstOrderPromoConfig,
): number {
  if (!config.enabled || subtotalIdr < config.minSubtotalIdr) return 0;
  return calculateCappedDiscount(subtotalIdr, config.percent, config.maxDiscountIdr);
}

export function isBundlingEligible(
  items: { productId: number; weightGrams: number }[],
  subtotalIdr: number,
  config: BundlingPromoConfig,
): BundlingEligibilityResult {
  if (!config.enabled) {
    return { eligible: false, reason: "disabled" };
  }
  const distinctProducts = new Set(items.map((item) => item.productId));
  if (distinctProducts.size < 2) {
    return { eligible: false, reason: "different_variants" };
  }
  if (subtotalIdr < config.minSubtotalIdr) {
    return { eligible: false, reason: "min_subtotal" };
  }
  return { eligible: true };
}

export function calculateBundlingDiscount(
  subtotalIdr: number,
  config: BundlingPromoConfig,
): number {
  if (!config.enabled || subtotalIdr < config.minSubtotalIdr) return 0;
  return calculateCappedDiscount(subtotalIdr, config.percent, config.maxDiscountIdr);
}

export function promoLabelOf(config: FirstOrderPromoConfig): string {
  return `Promo Pemesan Pertama (${config.percent}%, maks. ${formatRupiah(config.maxDiscountIdr)})`;
}

export function bundlingLabelOf(config: BundlingPromoConfig): string {
  return `Promo Bundling (${config.percent}%, maks. ${formatRupiah(config.maxDiscountIdr)})`;
}

// Menyesuaikan line_items untuk DOKU Checkout agar totalnya selalu sama persis
// dengan amount (total_idr setelah diskon) tanpa harga negatif.
export function dokuLineItemsWithDiscount(
  items: { name: string; quantity: number; price: number }[],
  discountIdr: number,
  totalIdr: number,
  promoTag = "Promo",
): { name: string; quantity: number; price: number }[] {
  if (discountIdr <= 0) {
    return items;
  }
  if (items.length === 1 && items[0] && items[0].quantity === 1) {
    return [
      {
        name: `${items[0].name} (${promoTag})`.slice(0, 100),
        quantity: 1,
        price: totalIdr,
      },
    ];
  }
  const summary = items.map((i) => `${i.name} x${i.quantity}`).join(", ");
  return [
    {
      name: `${summary} (${promoTag})`.slice(0, 100),
      quantity: 1,
      price: totalIdr,
    },
  ];
}
