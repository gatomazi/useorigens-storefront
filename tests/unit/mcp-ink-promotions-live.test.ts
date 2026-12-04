import { afterEach, describe, expect, test, vi } from "vitest";
import { McpToolError } from "@/lib/mcp/errors";
import { clearInkLiveCacheForTests, newBudget, storeInkPromotions } from "@/lib/mcp/ink-live";

/** GET /v1/stores/promotions, read live: pages, the credential, a short read and a refusal. One store per case: the 1 s pacing is per store. */
const raw = (id: number, over: Record<string, unknown> = {}) => ({ id, type: "standard", code: `COD${id}`, kind: "percentage", apply_automatically: false, available: true, discount_tiers: [], product_ids: [], ...over });
const page = (promotions: unknown[], over: Record<string, unknown> = {}) => ({ promotions, page: 1, per_page: 100, total_pages: 1, total_count: promotions.length, ...over });

function stubInk(...bodies: { status?: number; body: unknown }[]) {
  const queue = [...bodies];
  const fetchFn = vi.fn(async () => {
    const next = queue.shift() ?? bodies[bodies.length - 1];
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  clearInkLiveCacheForTests();
});

describe("storeInkPromotions", () => {
  test("reads every page with the write token (the read token may lack store.promotions.read) and parses each promotion", async () => {
    vi.stubEnv("INK_WRITE_TOKEN_SUL", "write-token");
    vi.stubEnv("INK_TOKEN_SUL", "read-token");
    const fetchFn = stubInk({ body: page([raw(1), raw(2)], { total_pages: 2, total_count: 3 }) }, { body: page([raw(3, { type: "order_bump", discount: "30.0", offer_mode: "fixed", offer_product_id: 5 })], { page: 2, total_pages: 2, total_count: 3 }) });
    const r = await storeInkPromotions("use-sul", newBudget());
    expect(r.promotions.map((p) => [p.id, p.type])).toEqual([["1", "standard"], ["2", "standard"], ["3", "order_bump"]]);
    expect(r.promotions[2].orderBump).toMatchObject({ discount: 30, offerProductId: "5" });
    expect(fetchFn.mock.calls.map((c) => (c as unknown as [string])[0].replace(/^https?:\/\/[^/]+/, ""))).toEqual(["/v1/stores/promotions?per_page=100&page=1", "/v1/stores/promotions?per_page=100&page=2"]);
    expect(((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>).Authorization).toBe("Bearer write-token");
    expect(((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].method)).toBe("GET");
  });

  test("a short read is INCOMPLETE_COVERAGE, never a smaller list; an unreadable promotion is counted", async () => {
    vi.stubEnv("INK_TOKEN_NORTE", "read-token");
    stubInk({ body: page([raw(1)], { total_count: 3 }) });
    const short = await storeInkPromotions("use-norte", newBudget()).catch((e: unknown) => e);
    expect(short).toBeInstanceOf(McpToolError);
    expect((short as McpToolError).code).toBe("INCOMPLETE_COVERAGE");

    vi.stubEnv("INK_TOKEN_CENTRO", "read-token");
    stubInk({ body: page([raw(1), { id: 2, type: "standard" }], { total_count: 2 }) });
    const r = await storeInkPromotions("use-centro", newBudget());
    expect(r.promotions).toHaveLength(1);
    expect(r.unreadable).toBe(1);
  });

  test("a second question inside 5 minutes is served from the cache, with no new request", async () => {
    vi.stubEnv("INK_TOKEN_SUL", "read-token");
    const fetchFn = stubInk({ body: page([raw(1)]) });
    const first = await storeInkPromotions("use-sul", newBudget());
    const second = await storeInkPromotions("use-sul", newBudget());
    expect(first.fromCache).toBe(false);
    expect(second.fromCache).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  test("a 403 is INK's own text (here: no scope), and a failed read is not cached", async () => {
    vi.stubEnv("INK_TOKEN_NORTE", "read-token");
    const fetchFn = stubInk({ status: 403, body: { error: "forbidden", message: "Token sem o escopo store.promotions.read" } }, { body: page([raw(1)]) });
    const denied = await storeInkPromotions("use-norte", newBudget()).catch((e: unknown) => e);
    expect((denied as McpToolError).code).toBe("INK_REJECTED");
    expect((denied as McpToolError).message).toContain("store.promotions.read");
    clearInkLiveCacheForTests();
    const ok = await storeInkPromotions("use-norte", newBudget());
    expect(ok.promotions).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
