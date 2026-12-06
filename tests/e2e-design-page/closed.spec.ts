import type { Page } from "@playwright/test";
import { expect, normalizeFbq, test } from "../e2e/fixtures";

/**
 * The design's own page closed (playwright.design-page.config.ts, `DESIGN_PAGE` unset): choosing a design always ends on its INK product page.
 * The page keeps existing in code for the day INK has a headless checkout; with `DESIGN_PAGE=on` the main suite covers it.
 */
const PAGE = "/sul/pr/pato-branco/ponto-de-origem";
const INK_PRODUCT = /^https:\/\/www\.usesul\.com\.br\/usesul\/product\//;

async function withFbqMock(page: Page): Promise<unknown[][]> {
  const calls: unknown[][] = [];
  await page.exposeFunction("__reportFbq", (args: unknown[]) => calls.push(normalizeFbq(args)));
  await page.addInitScript(() => {
    (window as unknown as { fbq: (...args: unknown[]) => void }).fbq = (...args: unknown[]) => (window as unknown as { __reportFbq: (args: unknown[]) => void }).__reportFbq(args);
    window.localStorage.setItem("useorigens:consent:marketing", JSON.stringify({ choice: "accepted", version: 2, decidedAt: "2026-09-23T00:00:00.000Z" }));
    // Stops the real navigation to INK (the document never unloads, so the click's event is read back safely), without aborting the request.
    document.addEventListener("click", (e) => { if ((e.target as HTMLElement | null)?.closest?.('a[href^="https://www.usesul.com.br"]')) e.preventDefault(); }, true);
  });
  return calls;
}

test.describe("the design page is closed", () => {
  test("given the design page URL, when requested, then it answers a temporary redirect (307, never a cached 308) to the INK product", async ({ request }) => {
    const res = await request.get(PAGE, { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers()["location"]).toMatch(INK_PRODUCT);
  });

  test("given a query string on the page URL, when requested, then it is still the same 307 (the page is ISR: it must never read the query, which fails in production)", async ({ request }) => {
    const res = await request.get(`${PAGE}?utm_source=meta&fbclid=abc123`, { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers()["location"]).toMatch(INK_PRODUCT);
  });

  test("given a style the city does not have, when requested, then it is still a 404, never a redirect", async ({ request }) => {
    expect((await request.get("/sul/pr/pato-branco/nao-existe", { maxRedirects: 0 })).status()).toBe(404);
  });

  test("given a browser and a crawler, when each requests the page URL, then both get the same 307 to INK (a streamed page could answer a browser with a 200 and a meta refresh)", async ({ request }) => {
    const agents = {
      chrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
      googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    };
    for (const userAgent of Object.values(agents)) {
      const res = await request.get(PAGE, { maxRedirects: 0, headers: { "user-agent": userAgent, accept: "text/html,application/xhtml+xml" } });
      expect(res.status()).toBe(307);
      expect(res.headers()["location"]).toMatch(INK_PRODUCT);
    }
  });

  test("given the sitemap, when read, then the city is listed and its design page, which only redirects, is not", async ({ request }) => {
    const xml = await (await request.get("/sitemap.xml")).text();
    expect(xml).toContain("/sul/pr/pato-branco</loc>");
    expect(xml).not.toContain("/sul/pr/pato-branco/ponto-de-origem");
  });

  test("given the home's hero, when drawn, then every product card is a link to INK (never the internal page) and the click is one GoToInk (hero_product)", async ({ page }) => {
    const calls = await withFbqMock(page);
    await page.goto("/sul");
    const cards = page.locator("section[aria-labelledby='hero-title'] ul a");
    expect(await cards.count()).toBeGreaterThan(0);
    for (const href of await cards.evaluateAll((els) => els.map((e) => e.getAttribute("href")))) expect(href).toMatch(INK_PRODUCT);
    await cards.first().click();
    const goToInk = calls.filter((c) => c[1] === "GoToInk");
    expect(goToInk).toHaveLength(1);
    expect(goToInk[0][2]).toMatchObject({ source_section: "hero_product" });
  });
});
