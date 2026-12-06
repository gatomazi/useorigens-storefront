import "server-only";
import type { InkProductNormalized } from "../catalog/types";
import type { CommerceStoreKey } from "../geo/regions";
import { INK_API_BASE_URL, tokenFor } from "./config";
import { normalizeInkProduct } from "./normalize";

/**
 * INK allows 100 req/min per store, shared by every integration on that store.
 * Stay far below it: one request every 1.5 s (~40/min), never parallel within a store.
 */
export const PACE_MS = 1500;
const BACKOFF_MS = [15_000, 30_000, 60_000, 60_000] as const;
const PER_PAGE = 100;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class InkApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "InkApiError";
  }
}

export type RequestBudget = { readonly max: number | undefined; used: number };

export async function getJson(url: string, token: string, budget?: RequestBudget): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    // Every HTTP attempt counts, retries included: the cap is a cap on real GETs against INK.
    if (budget && budget.max !== undefined && budget.used >= budget.max) {
      throw new InkApiError(`request cap of ${budget.max} reached before the fetch finished`, 0);
    }
    if (budget) budget.used++;
    let res: Response;
    try {
      // Read-only integration: GET only. Credentials travel only in the Authorization header.
      res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    } catch (error) {
      // Connection reset, DNS or timeout: transient like a 5xx. One lost page must not discard a ~70 min catalog sync.
      if (attempt < BACKOFF_MS.length) {
        await sleep(BACKOFF_MS[attempt]);
        continue;
      }
      throw new InkApiError(`INK request failed (${error instanceof Error ? error.message : String(error)})`, 0);
    }
    // 429 and 5xx mean INK is busy or restarting; any other status is final.
    if ((res.status === 429 || res.status >= 500) && attempt < BACKOFF_MS.length) {
      await sleep(BACKOFF_MS[attempt]);
      continue;
    }
    if (!res.ok) throw new InkApiError(`INK responded ${res.status}`, res.status);
    return res.json();
  }
}

export type FetchProgress = (info: { storeKey: CommerceStoreKey; page: number; totalPages: number }) => void;

/**
 * Fetches every visible, published product of one store. Throws on any non-recoverable failure, including
 * hitting `maxRequests` (a truncated catalog is never returned as if it were complete). `onRaw` sees every product exactly as INK sent
 * it, before normalization (the Google Merchant feed keeps fields the catalog drops, src/lib/merchant/source.ts).
 */
export async function fetchStoreProducts(
  storeKey: CommerceStoreKey,
  onProgress?: FetchProgress,
  maxRequests?: number,
  onRaw?: (raw: unknown) => void,
): Promise<{ products: InkProductNormalized[]; rejected: number; requests: number }> {
  const budget: RequestBudget = { max: maxRequests, used: 0 };
  const token = tokenFor(storeKey);
  if (!token) throw new InkApiError(`missing credential for ${storeKey}`, 0);

  const products: InkProductNormalized[] = [];
  let rejected = 0;
  let totalPages = 1;

  for (let page = 1; page <= totalPages; page++) {
    const url = `${INK_API_BASE_URL}/v1/stores/products?visible_in_store=true&per_page=${PER_PAGE}&page=${page}`;
    const body = (await getJson(url, token, budget)) as { products?: unknown; total_pages?: unknown };
    if (!Array.isArray(body.products) || typeof body.total_pages !== "number") {
      throw new InkApiError("unexpected INK response shape", 200);
    }
    totalPages = body.total_pages;

    for (const raw of body.products) {
      onRaw?.(raw);
      const product = normalizeInkProduct(raw, storeKey);
      if (product) products.push(product);
      else rejected++;
    }
    onProgress?.({ storeKey, page, totalPages });
    if (page < totalPages) await sleep(PACE_MS);
  }
  return { products, rejected, requests: budget.used };
}
