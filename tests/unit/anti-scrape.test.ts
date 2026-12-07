import { beforeEach, describe, expect, test } from "vitest";
import {
  clientKey, collectionPageOf, DEEP_PAGES_PER_MINUTE, DOCUMENTS_PER_MINUTE, FETCHES_PER_MINUTE, MAX_COLLECTION_PAGE, refusal, resetScrapeState, scrapeVerdict, type ScrapeRequest,
} from "@/lib/anti-scrape";

const T0 = Date.parse("2026-12-07T15:00:00Z");
const ip = "2804:3814:3:33ec:75b5:d941:7dc4:1a59";
const req = (over: Partial<ScrapeRequest> = {}): ScrapeRequest => ({ pathname: "/sul/colecoes/seu-lugar/3", ip, fetchOnly: false, verifiedBot: false, now: T0, ...over });
/** `n` requests, one every `everyMs`, starting at `from`; the verdict of the last one. */
const burst = (n: number, over: Partial<ScrapeRequest>, from = T0, everyMs = 100) => {
  let last = scrapeVerdict(req({ ...over, now: from }));
  for (let i = 1; i < n; i++) last = scrapeVerdict(req({ ...over, now: from + i * everyMs }));
  return last;
};

beforeEach(() => resetScrapeState());

describe("which pages are a collection's numbered pages", () => {
  test.each([
    ["/sul/colecoes/seu-lugar/7", 7],
    ["/regioes/colecoes/seu-lugar/7000", 7000],
    ["/centro-oeste/colecoes/black-week-01/2/", 2],
  ])("given %s, then it is page %i", (pathname, page) => expect(collectionPageOf(pathname)).toBe(page));
  test.each(["/sul/colecoes/seu-lugar", "/sul/colecoes/seu-lugar/abc", "/sul/rs/porto-alegre/pin", "/sul/colecoes/a/b/3", "/colecoes/x/3", "/sul/colecoes/seu-lugar/1234567"])("given %s, then it is no numbered page", (pathname) => expect(collectionPageOf(pathname)).toBeNull());
});

describe("who a client is", () => {
  test("given an IPv6 address, then it is its /64, however the address is written", () => {
    expect(clientKey("2804:3814:3:33ec:75b5:d941:7dc4:1a59")).toBe("2804:3814:3:33ec");
    expect(clientKey("2804:3814:3:33ec:8c15:f495:d983:af84")).toBe("2804:3814:3:33ec"); // the same network, another address of it
    expect(clientKey("2804:1AC:6001:47E2::1")).toBe("2804:1ac:6001:47e2");
    expect(clientKey("2001:db8::1")).toBe("2001:db8:0:0");
    expect(clientKey("::1")).toBe("0:0:0:0");
    expect(clientKey("1:2:3:4:5:6:7::")).toBe("1:2:3:4");
  });
  test("given an IPv4 address, then it is the address; anything else is nobody", () => {
    expect(clientKey("177.87.32.253")).toBe("177.87.32.253");
    for (const bad of [null, undefined, "", "unknown", "1:2:3", "1::2::3", "gggg::1", "1:2:3:4:5:6:7:8:9", "::ffff:1.2.3.4"]) expect(clientKey(bad)).toBeNull();
  });
});

describe("the ceiling of a collection's pages", () => {
  test("given a page past the ceiling, then it is a 404 for everybody, bots included, and the ceiling itself is served", () => {
    expect(scrapeVerdict(req({ pathname: `/sul/colecoes/seu-lugar/${MAX_COLLECTION_PAGE}` }))).toEqual({ action: "allow" });
    expect(scrapeVerdict(req({ pathname: `/sul/colecoes/seu-lugar/${MAX_COLLECTION_PAGE + 1}` }))).toEqual({ action: "not-found" });
    expect(scrapeVerdict(req({ pathname: "/regioes/colecoes/seu-lugar/6995", ip: null, verifiedBot: true }))).toEqual({ action: "not-found" });
  });
  test("given a refused request, then the response says so and is never stored", () => {
    const notFound = refusal({ action: "not-found" });
    expect([notFound.status, notFound.headers.get("cache-control"), notFound.headers.get("x-robots-tag")]).toEqual([404, "no-store", "noindex"]);
    const limited = refusal({ action: "limit", retryAfterS: 900 });
    expect([limited.status, limited.headers.get("retry-after"), limited.headers.get("cache-control")]).toEqual([429, "900", "no-store"]);
  });
});

describe("a client that walks many pages", () => {
  test("given a person opening collection pages one after another, when it stays under the limit, then nothing is refused", () => {
    expect(burst(DEEP_PAGES_PER_MINUTE, {}, T0, 4000)).toEqual({ action: "allow" });
  });
  test("given a walk over the limit inside a minute, then the client is refused on collection pages for 15 minutes, with the time to wait", () => {
    const verdict = burst(DEEP_PAGES_PER_MINUTE + 1, {}, T0, 1000);
    expect(verdict).toEqual({ action: "limit", retryAfterS: 15 * 60 });
    const waiting = scrapeVerdict(req({ now: T0 + 5 * 60_000 }));
    expect(waiting.action).toBe("limit");
    expect(waiting.action === "limit" && waiting.retryAfterS).toBeGreaterThan(9 * 60); // about ten minutes of the fifteen are left
    expect(waiting.action === "limit" && waiting.retryAfterS).toBeLessThan(11 * 60);
    // Its other pages are still served: the refusal is for the surface it was walking.
    expect(scrapeVerdict(req({ pathname: "/sul/rs/porto-alegre/pin", now: T0 + 5 * 60_000 }))).toEqual({ action: "allow" });
    expect(scrapeVerdict(req({ now: T0 + 16 * 60_000 }))).toEqual({ action: "allow" });
  });
  test("given the same client again after a refusal, then the next refusal lasts twice as long", () => {
    burst(DEEP_PAGES_PER_MINUTE + 1, {}, T0, 1000);
    const later = T0 + 20 * 60_000;
    expect(burst(DEEP_PAGES_PER_MINUTE + 1, {}, later, 1000)).toEqual({ action: "limit", retryAfterS: 30 * 60 });
  });
  test("given the client is a /64, when another address of it walks, then it counts as the same client", () => {
    let last = scrapeVerdict(req({ ip: "2804:3814:3:33ec:1::1", now: T0 }));
    for (let i = 1; i <= DEEP_PAGES_PER_MINUTE; i++) last = scrapeVerdict(req({ ip: `2804:3814:3:33ec:${i}::${i}`, now: T0 + i * 1000 }));
    expect(last.action).toBe("limit");
    expect(scrapeVerdict(req({ ip: "2804:3814:3:ffff::1", now: T0 + 20_000 }))).toEqual({ action: "allow" }); // another network
  });
  test("given many pages of any kind in a minute, then everything is refused for the client, not only collections", () => {
    const home = { pathname: "/sul/rs/porto-alegre/pin" };
    expect(burst(DOCUMENTS_PER_MINUTE, home, T0, 400)).toEqual({ action: "allow" });
    expect(scrapeVerdict(req({ ...home, now: T0 + DOCUMENTS_PER_MINUTE * 400 }))).toMatchObject({ action: "limit" });
    expect(scrapeVerdict(req({ pathname: "/", now: T0 + 60_000 }))).toMatchObject({ action: "limit" });
  });
  test("given a window that ended, then the count starts again", () => {
    burst(DEEP_PAGES_PER_MINUTE, {}, T0, 1000);
    expect(burst(DEEP_PAGES_PER_MINUTE, {}, T0 + 61_000, 1000)).toEqual({ action: "allow" });
  });
});

describe("what is never counted as a walk", () => {
  test("given a page that only prefetches, when many are asked, then it is not a page opened (a generous limit of its own)", () => {
    expect(burst(FETCHES_PER_MINUTE, { fetchOnly: true }, T0, 100)).toEqual({ action: "allow" });
    expect(scrapeVerdict(req({ fetchOnly: true, now: T0 + FETCHES_PER_MINUTE * 100 }))).toMatchObject({ action: "limit" });
    // Prefetches of collection pages do not count as the walk of pages either (a page of links prefetches its neighbours).
    expect(burst(DEEP_PAGES_PER_MINUTE * 3, { fetchOnly: true, ip: "177.87.32.253" }, T0, 100)).toEqual({ action: "allow" });
  });
  test("given a verified crawler or an unknown address, then it is never limited", () => {
    expect(burst(DOCUMENTS_PER_MINUTE * 3, { verifiedBot: true }, T0, 10)).toEqual({ action: "allow" });
    expect(burst(DOCUMENTS_PER_MINUTE * 3, { ip: null }, T0, 10)).toEqual({ action: "allow" });
    expect(burst(DOCUMENTS_PER_MINUTE * 3, { ip: "not an address" }, T0, 10)).toEqual({ action: "allow" });
  });
});
