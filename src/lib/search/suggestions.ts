import "server-only";
import { purchaseUrl } from "../catalog/commerce";
import { storeForRegion } from "../catalog/commerce-mode";
import { completeMembers } from "../catalog/collections";
import { getStoreCollections } from "../catalog/collections-file";
import { compareIds } from "../catalog/ranking";
import { getCatalog } from "../catalog/repository";
import type { MerchProduct } from "../catalog/types";
import type { RegionSlug } from "../geo/regions";
import { productSalesUnits } from "../podio/server";
import { readPublished } from "../site-config/published";
import { regionChrome, regionMegaMenu } from "../site-config/chrome";
import { todayInBrasilia } from "../site-config/checkpoints";
import { siteConfigHomeEnabled } from "../site-config/flag";
import { cityCollectionIds } from "./global-index";

/**
 * What the search shows BEFORE anything is typed (the sheet used to open empty): what sells, the collections and the states.
 *   bestSellers  the arts and the writing (merchandise designs: "Made In", "All You Need Is Chimarrão", "RS | Minimal"), ONE per `product_cluster_id`,
 *                by what they sold in the last 30 days (the pódio, else INK's cumulative count: `productSalesUnits`), then by what they sold in all. NEVER a
 *                design of a city: the place × family designs are not merchandise, and a merchandise design with a piece in the cities' collection ("Seu Lugar")
 *                is a city's (the search's own rule, global-index.ts). A state as a whole stays. Custom-made and partner products are not "what sells".
 *   collections  the menu "Produtos" categories (what the owner decided, without "Seu Lugar", which is every city) and the occasions.
 *   states       the region's states, with how many places each has.
 * No sales counts, no personal data: the same answer for everybody (cacheable). Pure picking in `pickBestSellers`; the rest reads what the header reads.
 */
export type SuggestionProduct = { id: string; title: string; href: string; image: string; price?: number };
export type SuggestionLink = { label: string; href: string; detail?: string };
export type SearchSuggestions = { v: 1; region: RegionSlug; bestSellers: SuggestionProduct[]; collections: SuggestionLink[]; states: SuggestionLink[] };

export const BEST_SELLERS_SHOWN = 8;
/** Collections whose products are not "what sells" to suggest: made to order for one person, and partners'. */
export const NOT_SUGGESTED_COLLECTIONS: readonly string[] = ["personalizados", "parceiros"];

/**
 * The merchandise designs to suggest, best first. `excluded`: product ids never suggested (a city's, custom-made, partners'); a design with ANY piece in it is
 * out. `units`: sales per product id in the window (null = none known: only the cumulative count ranks). A design nobody ever bought is not "most sold".
 */
export function pickBestSellers(products: readonly MerchProduct[], { units, excluded, limit = BEST_SELLERS_SHOWN }: { units: Readonly<Record<string, number>> | null; excluded: ReadonlySet<string>; limit?: number }): SuggestionProduct[] {
  const groups = new Map<string, MerchProduct[]>();
  for (const p of products) {
    if (!purchaseUrl(p) || !p.imageUrl) continue;
    const key = p.productClusterId ? `${p.commerceStoreKey}:c${p.productClusterId}` : `${p.commerceStoreKey}:p${p.inkProductId}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const scored: { product: SuggestionProduct; recent: number; total: number }[] = [];
  for (const members of groups.values()) {
    if (members.some((m) => excluded.has(m.inkProductId))) continue;
    const rep = [...members].sort((a, b) => a.name.length - b.name.length || b.totalSalesCount - a.totalSalesCount || compareIds(a.inkProductId, b.inkProductId))[0];
    const recent = members.reduce((n, m) => n + (units?.[m.inkProductId] ?? 0), 0);
    const total = members.reduce((n, m) => n + (m.totalSalesCount ?? 0), 0);
    if (recent <= 0 && total <= 0) continue;
    const prices = members.map((m) => m.price).filter((x): x is number => typeof x === "number" && x > 0);
    scored.push({ product: { id: rep.inkProductId, title: rep.name.replace(/\s+/g, " ").trim(), href: purchaseUrl(rep)!, image: rep.imageUrl, ...(prices.length > 0 ? { price: Math.min(...prices) } : {}) }, recent, total });
  }
  return scored
    .sort((a, b) => b.recent - a.recent || b.total - a.total || a.product.title.localeCompare(b.product.title, "pt-BR"))
    .slice(0, limit)
    .map((s) => s.product);
}

const memo = new Map<RegionSlug, { key: string; at: number; value: SearchSuggestions }>();
/** The pódio's 30-day counts arrive as a replaced file once a day: a short life covers it without reading it on every request. */
const MEMO_MS = 10 * 60 * 1000;

export function searchSuggestions(region: RegionSlug): SearchSuggestions {
  const catalog = getCatalog();
  const store = storeForRegion(region);
  const collections = getStoreCollections(store);
  const cms = siteConfigHomeEnabled() ? readPublished() : null;
  const key = [catalog.syncedAt, collections?.syncedAt ?? "-", cms && cms.source === "published" ? cms.checksum : cms ? "seed" : "off", todayInBrasilia()].join("#");
  const known = memo.get(region);
  if (known && known.key === key && Date.now() - known.at < MEMO_MS) return known.value;

  const records = collections?.collections ?? [];
  const excluded = new Set<string>(cityCollectionIds(records));
  for (const slug of NOT_SUGGESTED_COLLECTIONS) {
    const record = records.find((c) => c.slug === slug);
    for (const id of record ? (completeMembers(record) ?? record.memberIds) : []) excluded.add(id);
  }
  const { navigation } = regionChrome(region);
  const menu = navigation.categories.length > 0 ? regionMegaMenu(region, navigation.states) : null;
  const link = (l: { label: string; href: string; detail?: string }): SuggestionLink => ({ label: l.label, href: l.href, ...(l.detail ? { detail: l.detail } : {}) });
  const fromMenu: SuggestionLink[] = menu
    ? [...menu.categories.flatMap((c) => (c.kind === "collection" && c.href ? [link({ label: c.label, href: c.href, ...(c.detail ? { detail: c.detail } : {}) })] : [])), ...menu.strip.map(link)]
    : navigation.categories.filter((c) => !c.href.endsWith("/seu-lugar")).map(link);
  const value: SearchSuggestions = {
    v: 1,
    region,
    bestSellers: pickBestSellers(catalog.merch(region), { units: productSalesUnits(region), excluded }),
    collections: fromMenu.slice(0, 12),
    states: navigation.states.map(link),
  };
  memo.set(region, { key, at: Date.now(), value });
  return value;
}
