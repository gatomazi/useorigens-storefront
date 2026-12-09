import "server-only";
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import path from "node:path";
import { singleStoreDataDir } from "../catalog/commerce-mode";
import { PACE_MS, sleep } from "../ink/client";
import { INK_API_BASE_URL, tokenFor } from "../ink/config";
import { processSlot } from "../process-slot";
import { INK_PRODUCT_URL, type ScopeDoc } from "../site-config/schema";
import { inkSlugOf, type InkCardInfo, type InkListed, type InkSource } from "./ink-product";

export { inkSlugOf };
export type { InkCardInfo, InkListed, InkSource };

/**
 * The products that live at INK ("Personalizável Automático"), read from INK like any product: price, promotion, name and picture. The catalog sync
 * never sees them (it reads only what is visible in the store, and they may be sold by direct link), so they have a small file of their own:
 * `<single store dir>/personalizaveis.json`, `{ fetchedAt, items: { [slug]: { id, price, promotionalPrice, imageUrl } }, categoryId, list }`.
 *
 * Two things come from INK:
 * - `list`: every PUBLISHED product of the INK category `categoryRef()` ("Personalizáveis"): the personalisation page lists them all, by themselves;
 * - `items`: the price of each product a CMS model names by address (`inkUrl`), found or not in that category.
 *
 * The storefront never calls INK while rendering a page: it reads the file (cached by mtime). When the file is missing or older than `TTL_MS`, the
 * render only STARTS a refresh in the background (the next visit sees the new data); until then the model's own "Preço mostrado" stands in.
 * A refresh reads the category (one GET by its known id, or a scan of the store's categories the first time), one GET per product of it, and, for a
 * model's product outside the category not seen yet, pages through the products created since `CREATED_SINCE` (INK lists the newest first) until it
 * is found — a handful of requests at INK's polite pace, never the whole catalog.
 */
export const PERSONALIZABLES_FILE = "personalizaveis.json";
/** The day INK opened "Personalizável Automático" for the store; nothing of this kind was created before it. */
export const CREATED_SINCE = "2026-12-01";
export const TTL_MS = 3 * 60 * 60 * 1000;
/** Wait after a refresh that failed, or that ended without finding what it was asked for (a typo in an address, a category not created yet). */
const RETRY_AFTER_FAILURE_MS = 15 * 60 * 1000;
const MAX_PAGES = 10;
const MAX_LISTED = 60;
const MAX_CATEGORY_PAGES = 10;

/** `imageUrl`: the product's picture at INK (its storefront photo), when it is one of INK's own product images. */
export type InkPersonalizable = { id: string; price: string; promotionalPrice: string | null; imageUrl?: string };
/** `categoryId`: the INK category found for the configured name; `list`: its published products, by name (absent in a file from before the category). */
export type PersonalizablesFile = { version: 1; fetchedAt: string; items: Record<string, InkPersonalizable>; categoryId?: string; list?: InkListed[] };

/**
 * The INK category that holds the personalisation products (name, slug or number), from the environment. The personalisation page lists every
 * PUBLISHED product of it, with INK's own name, picture and price. It is a normal category made in INK's panel (it must be visible to be picked in a
 * product's step 2; INK returns the hidden products of a category too). Prefer its NUMBER once it exists: a name makes the first refresh scan every
 * category of the store (INK sends the product ids of all of them: ~9 MB, ~20 s).
 */
export const CATEGORY_ENV = "INK_PERSONALIZAVEIS_CATEGORIA";
export const DEFAULT_CATEGORY = "personalizaveis";
export const categoryRef = (env: Record<string, string | undefined> = process.env): string => env[CATEGORY_ENV]?.trim() || DEFAULT_CATEGORY;

const fold = (text: string): string => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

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

/** A product of the category as the page lists it: published, with a name, an address of the store and a price. */
export function listedOf(raw: unknown): InkListed | null {
  const base = personalizableOf(raw);
  if (!base) return null;
  const p = raw as Record<string, unknown>;
  const name = typeof p.name === "string" ? p.name.replace(/\s+/g, " ").trim() : "";
  const url = typeof p.store_product_url === "string" ? (p.store_product_url.split(/[?#]/)[0] ?? "").replace(/\/+$/, "") : "";
  if (!name || name.length > 120 || p.status !== "published" || !INK_PRODUCT_URL.test(url) || inkSlugOf(url) !== base.slug) return null;
  return { slug: base.slug, ...base.item, name, url };
}

const MAX_BODY_BYTES = 32 * 1024 * 1024;

/**
 * A GET that answers the parsed JSON, made with node:https and NOT with `fetch`. The refresh starts INSIDE a page's render (`refreshInBackground`), and Next
 * patches `fetch` for that render: a `cache: "no-store"` fetch (what the shared INK client sends) throws "Page changed from static to dynamic at runtime" in a
 * page with its own cache. The refresh died on its first request, silently, and INK's list never reached the page (found in production on 09/12/2026).
 * The token only travels in the header and is never part of an error message.
 */
export function httpGetJson(url: string, token: string, timeoutMs = 30_000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const send = target.protocol === "http:" ? httpRequest : httpsRequest;
    const req = send(target, { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "User-Agent": "useorigens-storefront" }, timeout: timeoutMs }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) req.destroy(new Error("INK answer too large"));
        else chunks.push(chunk);
      });
      res.on("end", () => {
        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) return reject(new Error(`INK responded ${res.statusCode}`));
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch {
          reject(new Error("INK answer is not JSON"));
        }
      });
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("INK request timed out")));
    req.on("error", reject);
    req.end();
  });
}

export type RefreshDeps = {
  getJson: (url: string) => Promise<unknown>;
  pause: () => Promise<void>;
  now: () => Date;
  base: string;
  /** The INK category to list (`categoryRef()`); absent = no category is read (what the tests that do not need it pass). */
  category?: string;
};

/** The category named `ref` and the ids of its products: by number (the one kept from before, or `ref` itself: one GET), else found by name or slug among the store's categories (a heavy scan, only until it is found). */
async function categoryMembers(ref: string, knownId: string | undefined, base: string, get: (url: string) => Promise<unknown>): Promise<{ id: string; productIds: string[] } | null> {
  const want = fold(ref);
  const matches = (c: Record<string, unknown>) => String(c.id) === ref.trim() || fold(String(c.slug ?? "")) === want || fold(String(c.name ?? "")) === want;
  const members = (c: Record<string, unknown>) => ({ id: String(c.id), productIds: (Array.isArray(c.product_ids) ? c.product_ids : []).map(String) });
  // The number of the category (from the environment, or kept from an earlier refresh) is one small GET; the scan below downloads ~9 MB, because INK sends
  // the product ids of EVERY category in the list (Seu Lugar alone has ~188 thousand).
  const byId = knownId ?? (/^\d{1,12}$/.test(ref.trim()) ? ref.trim() : undefined);
  if (byId) {
    try {
      const body = (await get(`${base}/v1/stores/collections/${byId}`)) as Record<string, unknown>;
      const c = (body.collection ?? body) as Record<string, unknown>;
      if (c && matches(c)) return members(c);
    } catch {
      /* the scan below decides */
    }
  }
  for (let page = 1; page <= MAX_CATEGORY_PAGES; page++) {
    const body = (await get(`${base}/v1/stores/collections?per_page=50&page=${page}`)) as { collections?: unknown; total_pages?: unknown };
    if (!Array.isArray(body.collections)) return null;
    const found = (body.collections as Record<string, unknown>[]).find(matches);
    if (found) return members(found);
    if (typeof body.total_pages === "number" && page >= body.total_pages) break;
  }
  return null;
}

/**
 * The new file for what is wanted: the products of the category (`deps.category`) and the products the CMS models name (`wanted`, by slug). A product
 * INK did not answer for keeps its previous values (a failed read never erases a price); one that is no longer wanted is dropped. Throws only when
 * INK could not be read at all.
 */
export async function refreshPersonalizables(wanted: readonly string[], previous: PersonalizablesFile | null, deps: RefreshDeps): Promise<PersonalizablesFile> {
  const items: Record<string, InkPersonalizable> = {};
  let requests = 0;
  let lastError = "";
  const get = async (url: string) => {
    if (requests++ > 0) await deps.pause();
    try {
      return await deps.getJson(url);
    } catch (error) {
      lastError = String(error instanceof Error ? error.message : error).slice(0, 80); // for the log: what INK (or the network) really said
      throw error;
    }
  };
  let reached = false;
  let categoryId: string | undefined;
  let list: InkListed[] | undefined;

  if (deps.category) {
    try {
      const category = await categoryMembers(deps.category, previous?.categoryId, deps.base, get);
      reached = true;
      list = []; // a category that does not exist (yet) is an empty list, and the caller tries again in 15 minutes
      if (category) {
        categoryId = category.id;
        for (const id of category.productIds.slice(0, MAX_LISTED)) {
          const before = previous?.list?.find((x) => x.id === id);
          try {
            const body = (await get(`${deps.base}/v1/stores/products/${id}`)) as { product?: unknown };
            const found = listedOf(body.product ?? body); // a product that is not published, or has no usable data, is not listed
            if (found) list.push(found);
          } catch {
            if (before) list.push(before);
          }
        }
        list.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
        for (const x of list) items[x.slug] = { id: x.id, price: x.price, promotionalPrice: x.promotionalPrice, ...(x.imageUrl ? { imageUrl: x.imageUrl } : {}) };
      }
    } catch {
      // INK could not be read for the category: what was known stays
      categoryId = previous?.categoryId;
      list = previous?.list;
    }
  }

  const missing = new Set<string>();
  for (const slug of wanted) {
    if (items[slug]) continue;
    const known = previous?.items[slug];
    if (!known) { missing.add(slug); continue; }
    try {
      const body = (await get(`${deps.base}/v1/stores/products/${known.id}`)) as { product?: unknown };
      reached = true;
      const found = personalizableOf(body.product ?? body);
      items[slug] = found?.slug === slug ? found.item : known;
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
  if (!reached && (wanted.length > 0 || deps.category)) throw new Error(`INK did not answer${lastError ? `: ${lastError}` : ""}`);
  return { version: 1, fetchedAt: deps.now().toISOString(), items, ...(categoryId ? { categoryId } : {}), ...(list ? { list } : {}) };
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
  if (memo.inFlight) return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const category = opts.deps ? opts.deps.category : categoryRef();
  if (wanted.length === 0 && !category) return;
  const nowMs = opts.nowMs ?? Date.now();
  const dir = opts.dir ?? singleStoreDataDir();
  const current = readPersonalizables(dir);
  // Fresh = recent, every wanted product there, and — when a category is configured — found, with its list read. A missing category is looked for again
  // after the short wait (it may have just been created), never after 3 hours.
  const fresh = current && nowMs - Date.parse(current.fetchedAt) < TTL_MS && wanted.every((s) => current.items[s]) && (!category || (current.list !== undefined && Boolean(current.categoryId)));
  if (fresh || nowMs < memo.notBefore) return;
  const token = opts.deps ? "test" : tokenFor("use-sul");
  if (!token) return;
  const deps: RefreshDeps = opts.deps ?? { getJson: (url) => httpGetJson(url, token), pause: () => sleep(PACE_MS), now: () => new Date(), base: INK_API_BASE_URL, ...(category ? { category } : {}) };
  memo.inFlight = true;
  void refreshPersonalizables(wanted, current, deps)
    .then((next) => {
      writePersonalizables(next, dir);
      // INK answered but did not give what we asked for (an address it does not list, a category that does not exist): without a pause the file would stay
      // "incomplete" and every render would scan again.
      if (wanted.some((slug) => !next.items[slug]) || (category && !next.categoryId)) memo.notBefore = nowMs + RETRY_AFTER_FAILURE_MS;
    })
    .catch((error: unknown) => {
      memo.notBefore = nowMs + RETRY_AFTER_FAILURE_MS;
      // Never silent: a refresh that cannot run must show in the logs (it did not, and the list stayed empty for hours).
      console.warn(JSON.stringify({ event: "personalizaveis.refresh-error", reason: String(error instanceof Error ? error.message : error).slice(0, 120) }));
    })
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

const EMPTY: InkSource = { card: () => null, listed: [] };

/**
 * What the personalisation page reads from INK: the card data (price and promotion, picture) of a model that names its product, and the published
 * products of the INK category. Empty until INK has answered; reading also starts a refresh when the file is stale. `docs`: every region's document of
 * the bundle (`Object.values(bundle.docs)`), see `wantedSlugsOf`.
 */
export function inkCatalog(docs: Iterable<DocWithModels | undefined>, opts: { dir?: string } = {}): InkSource {
  // A card is never worth a broken page: any trouble reading or starting the refresh means "no INK data yet".
  try {
    refreshInBackground(wantedSlugsOf(docs), opts.dir ? { dir: opts.dir } : {});
    const file = readPersonalizables(opts.dir);
    if (!file) return EMPTY;
    return {
      card: (inkUrl) => {
        const slug = inkSlugOf(inkUrl);
        const item = slug ? file.items[slug] : undefined;
        return item ? { price: { price: item.price, promotionalPrice: item.promotionalPrice }, ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}) } : null;
      },
      listed: file.list ?? [],
    };
  } catch {
    return EMPTY;
  }
}
