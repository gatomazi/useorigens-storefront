import { processSlot } from "./process-slot";

/**
 * Against the harvesting of the catalog through the public pages (somebody walking every page of every collection to copy the products and their
 * images, one residential IP after another). Pure decisions, no I/O: `proxy.ts` feeds it and turns the verdict into a response BEFORE anything is
 * rendered, so a refused request costs nothing.
 *
 * Three layers, from the cheapest:
 *  1. A collection's page number has a ceiling: nobody pages through thousands of pages by hand (the mini search and the filters are for that).
 *  2. A client that loads many pages of collections, or many pages of any kind, in a minute is refused for a while. "Client" = the IPv4 address or
 *     the IPv6 /64 (one customer's network; walking the addresses inside it changes nothing).
 *  3. Verified crawlers (Google, Meta, Bing...: Cloudflare's `cf.client.bot`, passed on as `x-verified-bot: true` by a Transform Rule that sets it on EVERY request, so a client cannot send its own) are never limited.
 */

/** The deepest page of a collection's paged grid that is served; past it the answer is a plain 404 (for everybody, bots included). */
export const MAX_COLLECTION_PAGE = 30;

/** A person who opens collection pages 2, 3... one by one does a few a minute; this many full page loads in a minute is somebody walking them. */
export const DEEP_PAGES_PER_MINUTE = 12;
/** Full page loads (any page) in a minute from one client. The whole site gets about this many a minute from everybody together on an ordinary day. */
export const DOCUMENTS_PER_MINUTE = 120;
/** Requests that only prefetch or fetch a page's data (navigation inside the page, not a new page): generous, but not infinite. */
export const FETCHES_PER_MINUTE = 400;

const WINDOW_MS = 60_000;
/** First refusal lasts this long; each new one for the same client doubles it, up to MAX_BAN_MS. */
const BAN_MS = 15 * 60_000;
const MAX_BAN_MS = 4 * 60 * 60_000;
/** The table never grows past this: it is swept (expired entries first) when it does. */
const MAX_CLIENTS = 20_000;

const COLLECTION_PAGE = /^\/[^/]+\/colecoes\/[^/]+\/(\d{1,6})\/?$/;

/** The page number when `pathname` is page N of a collection (`/sul/colecoes/seu-lugar/7`), else null (the collection's first page has no number). */
export function collectionPageOf(pathname: string): number | null {
  const m = COLLECTION_PAGE.exec(pathname);
  return m ? Number(m[1]) : null;
}

/**
 * One customer's network: an IPv4 address as is; an IPv6 address as its /64 (the first four groups, `::` expanded). null for anything else, so a
 * malformed or missing address is simply not limited.
 */
export function clientKey(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const value = ip.trim().toLowerCase();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) return value;
  if (!value.includes(":") || !/^[0-9a-f:.]+$/.test(value)) return null;
  const [head, tail, ...extra] = value.split("::");
  if (extra.length > 0) return null;
  const groups = (part: string | undefined) => (part ? part.split(":") : []);
  const left = groups(head);
  const right = groups(tail);
  if (tail === undefined && left.length !== 8) return null;
  const fill = tail === undefined ? 0 : 8 - left.length - right.length;
  if (fill < 0 || (tail !== undefined && fill < 1)) return null;
  const all = [...left, ...Array<string>(fill).fill("0"), ...right];
  if (all.length !== 8 || all.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return all.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

export type ScrapeRequest = {
  pathname: string;
  /** The address Cloudflare saw (`cf-connecting-ip`); null = unknown, never limited. */
  ip: string | null;
  /** The request only prefetches or fetches a page's data for the browser (`rsc` / `next-router-prefetch`), it is not a page being opened. */
  fetchOnly: boolean;
  /** Cloudflare says the request comes from a verified crawler. */
  verifiedBot: boolean;
  now: number;
};

export type ScrapeVerdict = { action: "allow" } | { action: "not-found" } | { action: "limit"; retryAfterS: number };

type Client = { windowStart: number; documents: number; deep: number; fetches: number; bannedUntil: number; banMs: number; scope: "collections" | "all" };
const clients = processSlot<Map<string, Client>>("anti-scrape-clients");

function table(): Map<string, Client> {
  return (clients.value ??= new Map());
}

function sweep(map: Map<string, Client>, now: number): void {
  for (const [key, c] of map) if (c.bannedUntil <= now && now - c.windowStart >= WINDOW_MS) map.delete(key);
  // Everybody is active and banned: forget the oldest windows rather than grow (a flood of addresses must not become a memory problem).
  if (map.size > MAX_CLIENTS) for (const key of [...map.keys()].slice(0, map.size - MAX_CLIENTS)) map.delete(key);
}

/** Tests only. */
export function resetScrapeState(): void {
  clients.value = null;
}

/** What to do with one request for a page of the storefront. Counts it, so it is called once per request. */
export function scrapeVerdict(req: ScrapeRequest): ScrapeVerdict {
  const page = collectionPageOf(req.pathname);
  if (page !== null && page > MAX_COLLECTION_PAGE) return { action: "not-found" };
  if (req.verifiedBot) return { action: "allow" };
  const key = clientKey(req.ip);
  if (!key) return { action: "allow" };

  const map = table();
  if (map.size >= MAX_CLIENTS) sweep(map, req.now);
  const known = map.get(key);
  const c: Client = known ?? { windowStart: req.now, documents: 0, deep: 0, fetches: 0, bannedUntil: 0, banMs: BAN_MS, scope: "all" };
  if (!known) map.set(key, c);
  if (req.now - c.windowStart >= WINDOW_MS || req.now < c.windowStart) Object.assign(c, { windowStart: req.now, documents: 0, deep: 0, fetches: 0 });

  const collectionRequest = page !== null;
  if (c.bannedUntil > req.now && (c.scope === "all" || collectionRequest)) return { action: "limit", retryAfterS: Math.ceil((c.bannedUntil - req.now) / 1000) };

  if (req.fetchOnly) c.fetches++;
  else {
    c.documents++;
    if (page !== null) c.deep++;
  }

  const ban = (scope: Client["scope"]): ScrapeVerdict => {
    c.bannedUntil = req.now + c.banMs;
    c.scope = scope;
    const retryAfterS = Math.ceil(c.banMs / 1000);
    c.banMs = Math.min(c.banMs * 2, MAX_BAN_MS);
    return { action: "limit", retryAfterS };
  };
  if (c.documents > DOCUMENTS_PER_MINUTE || c.fetches > FETCHES_PER_MINUTE) return ban("all");
  if (c.deep > DEEP_PAGES_PER_MINUTE) return ban("collections");
  return { action: "allow" };
}

/** The response for a refused request: nothing rendered, nothing cached, nothing indexed. */
export function refusal(verdict: Exclude<ScrapeVerdict, { action: "allow" }>): Response {
  const headers: Record<string, string> = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  if (verdict.action === "not-found") return new Response("Not found", { status: 404, headers });
  return new Response("Too many requests", { status: 429, headers: { ...headers, "Retry-After": String(verdict.retryAfterS) } });
}
