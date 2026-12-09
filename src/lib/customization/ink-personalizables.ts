import "server-only";
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { singleStoreDataDir } from "../catalog/commerce-mode";
import { getJson, PACE_MS, sleep } from "../ink/client";
import { INK_API_BASE_URL, tokenFor } from "../ink/config";
import { processSlot } from "../process-slot";
import type { ScopeDoc } from "../site-config/schema";
import type { ShownPrice } from "./price";

/**
 * The price of a personalisation product that lives at INK ("Personalizável Automático"), read from INK like any product's. The catalog sync never
 * sees these products (it reads only what is visible in the store, and they are sold by direct link), so they have a small file of their own:
 * `<single store dir>/personalizaveis.json`, `{ fetchedAt, items: { [slug]: { id, price, promotionalPrice } } }`.
 *
 * The storefront never calls INK while rendering a page: it reads the file (cached by mtime). When the file is missing or older than `TTL_MS`, the
 * render only STARTS a refresh in the background (the next visit sees the new price); until then the model's own "Preço mostrado" stands in.
 * A refresh takes one GET per product already known (by id) and, for a product not seen yet, pages through the products created since
 * `CREATED_SINCE` (INK lists the newest first) until it is found — a handful of requests at INK's polite pace, never the whole catalog.
 */
export const PERSONALIZABLES_FILE = "personalizaveis.json";
/** The day INK opened "Personalizável Automático" for the store; nothing of this kind was created before it. */
export const CREATED_SINCE = "2026-12-01";
export const TTL_MS = 3 * 60 * 60 * 1000;
/** Wait after a refresh that failed, or that ended without finding a product it was asked for (a typo in the address, a product INK no longer lists). */
const RETRY_AFTER_FAILURE_MS = 15 * 60 * 1000;
const MAX_PAGES = 10;

/** `imageUrl`: the product's picture at INK (its storefront photo), when it is one of INK's own product images. */
export type InkPersonalizable = { id: string; price: string; promotionalPrice: string | null; imageUrl?: string };
export type PersonalizablesFile = { version: 1; fetchedAt: string; items: Record<string, InkPersonalizable> };

/** `https://loja.useorigens.com.br/useorigens/product/<slug>` → `<slug>`. */
export const inkSlugOf = (inkUrl: string): string | null => /\/product\/([a-z0-9-]{1,120})$/.exec(inkUrl)?.[1] ?? null;

/** The only pictures a card may take from INK: its own product images (the same host next.config.ts lets the site show). */
export const INK_IMAGE_URL = /^https:\/\/gcp-images\.majestic\.ink\.rsvcloud\.com\/images\/product_v2\/(?!.*\.\.)[A-Za-z0-9/_.-]{1,200}$/;

/** INK sends "124.9" / "99.9": the site writes prices as "124.90". null = not a usable price. */
function cents(value: unknown): string | null {
  const n = typeof value === "string" || typeof value === "number" ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n.toFixed(2) : null;
}

/** One product of INK's answer as the file keeps it; null when it has no usable price. A promotion at or above the price is no promotion. */
export function personalizableOf(raw: unknown): { slug: string; item: InkPersonalizable } | null {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const price = cents(p.price);
  const id = typeof p.id === "number" || typeof p.id === "string" ? String(p.id) : null;
  if (!price || !id || typeof p.slug !== "string" || !/^[a-z0-9-]{1,120}$/.test(p.slug)) return null;
  const promo = cents(p.promotional_price);
  const imageUrl = typeof p.main_image_url === "string" && INK_IMAGE_URL.test(p.main_image_url) ? p.main_image_url : undefined;
  return { slug: p.slug, item: { id, price, promotionalPrice: promo && Number(promo) < Number(price) ? promo : null, ...(imageUrl ? { imageUrl } : {}) } };
}

export type RefreshDeps = {
  getJson: (url: string) => Promise<unknown>;
  pause: () => Promise<void>;
  now: () => Date;
  base: string;
};

/**
 * The new file for the wanted slugs. A product INK did not answer for keeps its previous values (a failed read never erases a price); one that is
 * no longer wanted is dropped. Throws only when INK could not be read at all.
 */
export async function refreshPersonalizables(wanted: readonly string[], previous: PersonalizablesFile | null, deps: RefreshDeps): Promise<PersonalizablesFile> {
  const items: Record<string, InkPersonalizable> = {};
  const missing = new Set<string>();
  let requests = 0;
  const get = async (url: string) => {
    if (requests++ > 0) await deps.pause();
    return deps.getJson(url);
  };
  let reached = false;
  for (const slug of wanted) {
    const known = previous?.items[slug];
    if (!known) { missing.add(slug); continue; }
    try {
      const body = (await get(`${deps.base}/v1/stores/products/${known.id}`)) as { product?: unknown };
      reached = true;
      const found = personalizableOf(body.product ?? body);
      if (found?.slug === slug) items[slug] = found.item;
      else items[slug] = known;
    } catch {
      items[slug] = known;
    }
  }
  for (let page = 1; missing.size > 0 && page <= MAX_PAGES; page++) {
    const body = (await get(`${deps.base}/v1/stores/products?begin_date=${CREATED_SINCE}&per_page=100&page=${page}`)) as { products?: unknown; total_pages?: unknown };
    reached = true;
    if (!Array.isArray(body.products)) break;
    for (const raw of body.products) {
      const found = personalizableOf(raw);
      if (found && missing.has(found.slug)) { items[found.slug] = found.item; missing.delete(found.slug); }
    }
    if (typeof body.total_pages === "number" && page >= body.total_pages) break;
    if (body.products.length < 100) break;
  }
  if (!reached && wanted.length > 0) throw new Error("INK did not answer");
  return { version: 1, fetchedAt: deps.now().toISOString(), items };
}

// ---- the file, the cache and the background refresh ------------------------------------------------------------------------------------------

const filePath = (dir: string): string => path.join(dir, PERSONALIZABLES_FILE);

/**
 * The module's memory — the parsed file (by mtime), the refresh in progress, the earliest time of the next one — in a process slot: the bundler may
 * load this module once per graph (src/lib/process-slot.ts), and two copies would each run a refresh and race on the same file.
 */
type State = { cache: { file: string; mtimeMs: number; value: PersonalizablesFile | null } | null; inFlight: boolean; notBefore: number };
const slot = processSlot<State>("ink-personalizables");
const state = (): State => (slot.value ??= { cache: null, inFlight: false, notBefore: 0 });

/** The file as it is on disk (null when missing or unreadable). Sync and cheap enough to call while rendering: cached by mtime. */
export function readPersonalizables(dir: string = singleStoreDataDir()): PersonalizablesFile | null {
  const file = filePath(dir);
  let mtimeMs: number;
  try {
    mtimeMs = statSync(file).mtimeMs;
  } catch {
    return null;
  }
  const memo = state();
  if (memo.cache && memo.cache.file === file && memo.cache.mtimeMs === mtimeMs) return memo.cache.value;
  let value: PersonalizablesFile | null = null;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<PersonalizablesFile>;
    if (raw.version === 1 && typeof raw.fetchedAt === "string" && raw.items && typeof raw.items === "object") value = raw as PersonalizablesFile;
  } catch {
    value = null;
  }
  memo.cache = { file, mtimeMs, value };
  return value;
}

export function writePersonalizables(file: PersonalizablesFile, dir: string = singleStoreDataDir()): void {
  mkdirSync(dir, { recursive: true });
  const target = filePath(dir);
  const tmp = `${target}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(file));
  renameSync(tmp, target);
}

/** Starts a refresh in the background when the file is stale and nothing is running; never awaited, never throws. */
export function refreshInBackground(wanted: readonly string[], opts: { dir?: string; deps?: RefreshDeps; nowMs?: number } = {}): void {
  const memo = state();
  if (wanted.length === 0 || memo.inFlight) return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const nowMs = opts.nowMs ?? Date.now();
  const dir = opts.dir ?? singleStoreDataDir();
  const current = readPersonalizables(dir);
  const fresh = current && nowMs - Date.parse(current.fetchedAt) < TTL_MS && wanted.every((s) => current.items[s]);
  if (fresh || nowMs < memo.notBefore) return;
  const token = opts.deps ? "test" : tokenFor("use-sul");
  if (!token) return;
  const deps: RefreshDeps = opts.deps ?? { getJson: (url) => getJson(url, token), pause: () => sleep(PACE_MS), now: () => new Date(), base: INK_API_BASE_URL };
  memo.inFlight = true;
  void refreshPersonalizables(wanted, current, deps)
    .then((next) => {
      writePersonalizables(next, dir);
      // INK answered but did not list a product we asked for: without a pause the file would stay "incomplete" and every render would scan again.
      if (wanted.some((slug) => !next.items[slug])) memo.notBefore = nowMs + RETRY_AFTER_FAILURE_MS;
    })
    .catch(() => { memo.notBefore = nowMs + RETRY_AFTER_FAILURE_MS; })
    .finally(() => { memo.inFlight = false; });
}

/** Test-only. */
export function resetPersonalizablesForTests(): void {
  slot.value = null;
}

type DocWithModels = Pick<ScopeDoc, "customizers">;

/**
 * Every INK product the PUBLIC documents ask a price for, once each: the active models that live at INK, in any region. The file is one for the
 * whole store, so every render asks for the same set — a refresh made for one region must never drop (and then re-fetch) the other's products.
 */
export function wantedSlugsOf(docs: Iterable<DocWithModels | undefined>): string[] {
  const slugs = new Set<string>();
  for (const doc of docs) for (const model of doc?.customizers ?? []) if (model.active && model.inkUrl) { const slug = inkSlugOf(model.inkUrl); if (slug) slugs.add(slug); }
  return [...slugs];
}

/** What INK tells the site about a product that lives there: its price (and promotion) and its picture. */
export type InkCardInfo = { price: ShownPrice; imageUrl?: string };

/**
 * What a card shows for a model that lives at INK: INK's own price and promotion, as a product's card does, and its picture when the model has none
 * of its own. `null` = INK has not answered for it yet (the caller falls back to the model's own price and picture). Reading also starts a refresh
 * when the file is stale. `docs`: every region's document of the bundle (`Object.values(bundle.docs)`), see `wantedSlugsOf`.
 */
export function inkCardLookup(docs: Iterable<DocWithModels | undefined>, opts: { dir?: string } = {}): (inkUrl: string) => InkCardInfo | null {
  const wanted = wantedSlugsOf(docs);
  if (wanted.length === 0) return () => null;
  // A card is never worth a broken page: any trouble reading or starting the refresh means "no INK data yet".
  try {
    refreshInBackground(wanted, opts.dir ? { dir: opts.dir } : {});
    const file = readPersonalizables(opts.dir);
    return (inkUrl) => {
      const slug = inkSlugOf(inkUrl);
      const item = slug ? file?.items[slug] : undefined;
      return item ? { price: { price: item.price, promotionalPrice: item.promotionalPrice }, ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}) } : null;
    };
  } catch {
    return () => null;
  }
}

/** Only the price of `inkCardLookup`. */
export function inkPriceLookup(docs: Iterable<DocWithModels | undefined>, opts: { dir?: string } = {}): (inkUrl: string) => ShownPrice | null {
  const lookup = inkCardLookup(docs, opts);
  return (inkUrl) => lookup(inkUrl)?.price ?? null;
}
