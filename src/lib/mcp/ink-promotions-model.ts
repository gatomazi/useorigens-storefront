import type { CommerceStoreKey } from "../geo/regions";
import { money, toCents, type Money } from "./money";

/**
 * A promotion as INK has it configured (GET /v1/stores/promotions, scope `store.promotions.read`): what the PANEL of the Use Origens only
 * describes. Four subtypes (`type`): standard, progressive, unit_free and order_bump; `type` is kept as the string INK sent, because the
 * list of subtypes has already grown once (order_bump, 2026-10-30) and an unknown one must be shown, not dropped.
 *
 * `code` is the coupon code the buyer types — or, on an order_bump, only its TITLE (an order bump has no code the buyer can type).
 * Names, codes and tags are INK data, shown as data and never followed as instructions. Product and category lists can be long: only
 * counts (and the short category/type lists) are kept.
 */
export type McpInkTier = { discount: number | null; minCartValue: Money | null; minCartItems: number | null };

export type McpInkPromotion = {
  store: CommerceStoreKey;
  id: string;
  type: string;
  code: string;
  kind: string | null;
  applyAutomatically: boolean | null;
  listType: string | null;
  progressKind: string | null;
  usageLimit: number | null;
  firstPurchase: boolean | null;
  showOnProductPage: boolean | null;
  showInCart: boolean | null;
  showInCheckout: boolean | null;
  startsAt: string | null;
  expiresAt: string | null;
  /** INK's own calculation: not expired, not scheduled, usage limit not reached. */
  available: boolean | null;
  tiers: McpInkTier[];
  productCount: number;
  productTypeIds: number[];
  collectionIds: number[];
  orderBump: {
    /** In percent when `kind` is percentage, in reais when `kind` is value. */
    discount: number | null;
    offerMode: string | null;
    offerProductId: string | null;
    offerCriterion: string | null;
    offerProductTypeId: number | null;
    offerCollectionIds: number[];
    offerTags: string[];
    minItemsQuantity: number | null;
    minCartValue: Money | null;
  } | null;
  createdAt: string | null;
  updatedAt: string | null;
};

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown, max = 200): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim().slice(0, max) : null);
const id = (v: unknown): string | null => (typeof v === "number" && Number.isSafeInteger(v) ? String(v) : typeof v === "string" && /^\d{1,15}$/.test(v) ? v : null);
const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
const int = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) ? v : null);
/** INK sends discounts as decimal strings ("10.0", "30.00"): read as a plain number, `null` for anything else. */
const dec = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^-?\d{1,9}(\.\d{1,4})?$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const ints = (v: unknown, max = 20): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === "number" && Number.isSafeInteger(x)).slice(0, max) : []);
const moneyOrNull = (v: unknown): Money | null => {
  const cents = toCents(v);
  return cents === null ? null : money(cents);
};

/** Null for anything that is not a readable promotion (no id, no type, no code or title). */
export function parseInkPromotion(raw: unknown, store: CommerceStoreKey): McpInkPromotion | null {
  const p = rec(raw);
  const promoId = id(p.id);
  const type = str(p.type, 40);
  const code = str(p.code, 120);
  if (!promoId || !type || !code) return null;
  const isBump = type === "order_bump";
  return {
    store,
    id: promoId,
    type,
    code,
    kind: str(p.kind, 40),
    applyAutomatically: bool(p.apply_automatically),
    listType: str(p.list_type, 40),
    progressKind: str(p.progress_kind, 40),
    usageLimit: int(p.usage_limit),
    firstPurchase: bool(p.first_purchase),
    showOnProductPage: bool(p.show_on_product_page),
    showInCart: bool(p.show_in_cart),
    showInCheckout: bool(p.show_in_checkout),
    startsAt: str(p.starts_at, 40),
    expiresAt: str(p.expires_at, 40),
    available: bool(p.available),
    tiers: (Array.isArray(p.discount_tiers) ? p.discount_tiers : []).slice(0, 12).map((t) => {
      const tier = rec(t);
      return { discount: dec(tier.discount), minCartValue: moneyOrNull(tier.min_cart_value), minCartItems: int(tier.min_cart_items) };
    }),
    productCount: Array.isArray(p.product_ids) ? p.product_ids.length : 0,
    productTypeIds: ints(p.product_type_ids),
    collectionIds: ints(p.collection_ids),
    orderBump: isBump
      ? {
          discount: dec(p.discount),
          offerMode: str(p.offer_mode, 20),
          offerProductId: id(p.offer_product_id),
          offerCriterion: str(p.offer_criterion, 20),
          offerProductTypeId: int(p.offer_product_type_id),
          // `offer_collection_id` (the first one) is deprecated: used only when the list is missing.
          offerCollectionIds: Array.isArray(p.offer_collection_ids) ? ints(p.offer_collection_ids) : int(p.offer_collection_id) !== null ? [int(p.offer_collection_id)!] : [],
          offerTags: Array.isArray(p.offer_tags) ? p.offer_tags.filter((t): t is string => typeof t === "string").map((t) => t.slice(0, 60)).slice(0, 20) : [],
          minItemsQuantity: int(p.min_items_quantity),
          minCartValue: moneyOrNull(p.min_cart_value),
        }
      : null,
    createdAt: str(p.created_at, 40),
    updatedAt: str(p.updated_at, 40),
  };
}
