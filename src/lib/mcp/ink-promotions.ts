import type { CommerceStoreKey, RegionSlug } from "../geo/regions";
import type { McpInkPromotion } from "./ink-promotions-model";
import { codeKey } from "./promotions";

/**
 * What the tools say about INK's own promotions, and how they are tied to the panel's coupons. Two sources that are never mixed up:
 * the panel DESCRIBES a coupon to the buyer; INK APPLIES the promotion. The cross-check lists where the two disagree, and says nothing when
 * a store could not be read: a half-read INK would turn every panel coupon into "missing in INK".
 */
export type InkPromotionStatus = "live" | "scheduled" | "ended" | "unavailable" | "unknown";

const at = (iso: string | null): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};

/**
 * Status NOW. INK's `available` is calculated (not expired, not scheduled, under its usage limit); the dates tell which of those it was:
 * `unavailable` is then a promotion INK itself says is not valid now although its window is open — in practice, the usage limit reached.
 */
export function inkPromotionStatus(p: Pick<McpInkPromotion, "startsAt" | "expiresAt" | "available">, now: number): InkPromotionStatus {
  const start = at(p.startsAt);
  const end = at(p.expiresAt);
  if (start !== null && now < start) return "scheduled";
  if (end !== null && now >= end) return "ended";
  if (p.available === true) return "live";
  if (p.available === false) return "unavailable";
  return "unknown";
}

const strip = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0)));

const unitOf = (kind: string | null): "%" | "R$" | undefined => (kind === "percentage" ? "%" : kind === "value" ? "R$" : undefined);

export function inkPromotionRow(p: McpInkPromotion, now: number) {
  const bump = p.orderBump;
  return strip({
    store: p.store,
    id: p.id,
    type: p.type,
    // An order bump's `code` is only its title: there is nothing for the buyer to type.
    ...(bump ? { title: p.code } : { code: p.code }),
    status: inkPromotionStatus(p, now),
    kind: p.kind,
    apply_automatically: bump ? undefined : p.applyAutomatically,
    first_purchase: p.firstPurchase || undefined,
    usage_limit: p.usageLimit,
    starts_at: p.startsAt,
    expires_at: p.expiresAt,
    shown_on: strip({ product_page: p.showOnProductPage || undefined, cart: p.showInCart || undefined, checkout: p.showInCheckout || undefined }),
    ...(bump
      ? {
          order_bump: strip({
            discount: bump.discount,
            discount_unit: unitOf(p.kind) ?? "%",
            offer_mode: bump.offerMode,
            offer_product_id: bump.offerProductId,
            offer_criterion: bump.offerCriterion,
            offer_product_type_id: bump.offerProductTypeId,
            offer_collection_ids: bump.offerCollectionIds,
            offer_tags: bump.offerTags,
            min_items_quantity: bump.minItemsQuantity,
            min_cart_value: bump.minCartValue,
          }),
        }
      : {
          progress_kind: p.progressKind,
          discount_tiers: p.tiers.map((t) => strip({ discount: t.discount, discount_unit: unitOf(p.kind), min_cart_value: t.minCartValue, min_cart_items: t.minCartItems })),
          scope: strip({ list_type: p.listType, products: p.productCount || undefined, product_type_ids: p.productTypeIds, collection_ids: p.collectionIds }),
        }),
  });
}

/** Live first, then scheduled, ended and the rest; inside each, the code. */
const STATUS_RANK: Record<InkPromotionStatus, number> = { live: 0, scheduled: 1, unavailable: 2, unknown: 3, ended: 4 };
export function sortInkPromotions(list: readonly McpInkPromotion[], now: number): McpInkPromotion[] {
  return [...list].sort((a, b) => STATUS_RANK[inkPromotionStatus(a, now)] - STATUS_RANK[inkPromotionStatus(b, now)] || a.type.localeCompare(b.type) || a.code.localeCompare(b.code, "pt-BR"));
}

type PanelRow = { region: RegionSlug; id: string; type: string; title: string; code?: string; status: string };

/**
 * Where the panel and INK disagree on a coupon CODE (an order bump has no code; an automatic promotion needs none, so it is not a coupon):
 *   - `panel_coupons_not_in_ink`: a coupon the panel shows (live or scheduled) that the store's INK does not have — the buyer would type it
 *     and INK would refuse;
 *   - `ink_coupons_not_in_panel`: a code the buyer must type, live or scheduled in INK, that the panel does not mention — it may be
 *     intentional (a private code), but nobody told the buyers.
 * Only stores INK answered for are compared.
 */
export function panelInkCrossCheck(args: {
  /** The panel's rows the owner asked about (a `region` narrows them): the coupons checked against INK. */
  panel: readonly PanelRow[];
  /** Every panel row, whatever the `region`: what counts as "the panel mentions this code". A single store sells every region, so a region filter must not turn the other regions' coupons into strangers. */
  allPanel: readonly PanelRow[];
  ink: ReadonlyMap<CommerceStoreKey, readonly McpInkPromotion[]>;
  storeOfRegion: (region: RegionSlug) => CommerceStoreKey;
  regionsOfStore: (store: CommerceStoreKey) => readonly RegionSlug[];
  now: number;
}) {
  const { panel, allPanel, ink, now } = args;
  const inkCodes = (store: CommerceStoreKey) => new Set((ink.get(store) ?? []).filter((p) => !p.orderBump).map((p) => codeKey(p.code)));
  const panel_coupons_not_in_ink = panel
    .filter((r) => r.type === "coupon" && r.code && (r.status === "live" || r.status === "scheduled"))
    .filter((r) => ink.has(args.storeOfRegion(r.region)) && !inkCodes(args.storeOfRegion(r.region)).has(codeKey(r.code!)))
    .map((r) => ({ code: r.code!, region: r.region, id: r.id, title: r.title, status: r.status, store: args.storeOfRegion(r.region) }));
  const ink_coupons_not_in_panel = [...ink.entries()].flatMap(([store, list]) => {
    const known = new Set(allPanel.filter((r) => r.code && args.regionsOfStore(store).includes(r.region)).map((r) => codeKey(r.code!)));
    return list
      .filter((p) => !p.orderBump && p.applyAutomatically === false)
      .filter((p) => ["live", "scheduled"].includes(inkPromotionStatus(p, now)))
      .filter((p) => !known.has(codeKey(p.code)))
      .map((p) => ({ code: p.code, store, id: p.id, type: p.type, status: inkPromotionStatus(p, now) }));
  });
  return { panel_coupons_not_in_ink, ink_coupons_not_in_panel };
}

/** INK promotions by code (case ignored), for tying a code seen on the orders to its INK configuration. Order bumps have no code. */
export function inkByCode(ink: ReadonlyMap<CommerceStoreKey, readonly McpInkPromotion[]>, now: number): Map<string, { store: CommerceStoreKey; id: string; type: string; status: InkPromotionStatus }[]> {
  const out = new Map<string, { store: CommerceStoreKey; id: string; type: string; status: InkPromotionStatus }[]>();
  for (const [store, list] of ink) {
    for (const p of list) {
      if (p.orderBump) continue;
      const k = codeKey(p.code);
      out.set(k, [...(out.get(k) ?? []), { store, id: p.id, type: p.type, status: inkPromotionStatus(p, now) }]);
    }
  }
  return out;
}
