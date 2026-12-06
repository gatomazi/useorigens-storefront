import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getJson, InkApiError, type RequestBudget } from "@/lib/ink/client";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// The four back-offs of client.ts (15 + 30 + 60 + 60 s): enough to run every wait of one request.
const ALL_BACKOFFS_MS = 165_000;

describe("getJson retries transient INK failures", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test("given a 503 and then a 200, when fetched, then it waits, retries and returns the body", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const result = getJson("https://ink.test/x", "t");
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(result).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("given a network error and then a 200, when fetched, then it retries and returns the body", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const result = getJson("https://ink.test/x", "t");
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(result).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("given a 429 and then a 200, when fetched, then it still retries (behaviour kept)", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json({}, 429)).mockResolvedValueOnce(json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const result = getJson("https://ink.test/x", "t");
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(result).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("given a 503 that never clears, when the back-offs run out, then it throws the 503", async () => {
    const fetchMock = vi.fn(async () => json({}, 503));
    vi.stubGlobal("fetch", fetchMock);
    const result = getJson("https://ink.test/x", "t");
    const assertion = expect(result).rejects.toMatchObject({ name: "InkApiError", status: 503, message: "INK responded 503" });
    await vi.advanceTimersByTimeAsync(ALL_BACKOFFS_MS);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  test("given a network error that never clears, when the back-offs run out, then it throws an InkApiError with status 0", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = getJson("https://ink.test/x", "t");
    const assertion = expect(result).rejects.toMatchObject({ name: "InkApiError", status: 0, message: expect.stringContaining("fetch failed") });
    await vi.advanceTimersByTimeAsync(ALL_BACKOFFS_MS);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  test("given a 404, when fetched, then it throws at once without retrying", async () => {
    const fetchMock = vi.fn(async () => json({}, 404));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getJson("https://ink.test/x", "t")).rejects.toMatchObject({ status: 404 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("given a request cap, when 503 retries use it up, then it stops at the cap instead of retrying past it", async () => {
    const fetchMock = vi.fn(async () => json({}, 503));
    vi.stubGlobal("fetch", fetchMock);
    const budget: RequestBudget = { max: 2, used: 0 };
    const result = getJson("https://ink.test/x", "t", budget);
    const assertion = expect(result).rejects.toBeInstanceOf(InkApiError);
    await vi.advanceTimersByTimeAsync(ALL_BACKOFFS_MS);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(budget.used).toBe(2);
  });
});
