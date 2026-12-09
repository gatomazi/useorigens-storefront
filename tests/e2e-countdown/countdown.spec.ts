import { expect, test, type Page } from "@playwright/test";
import { countdownParts } from "../../src/lib/site-config/countdown";

const ENDS = Number(process.env.COUNTDOWN_ENDS);
const digits = (page: Page) => page.evaluate(() => ["days", "hours", "minutes"].map((k) => document.querySelector(`[data-testid="countdown-${k}"]`)?.textContent ?? null));
const two = (n: number) => String(n).padStart(2, "0");

test.describe("Contagem regressiva na home", () => {
  test("the server's HTML already carries the band: title, text, button and the digits of the instant it was built", async ({ request }) => {
    const html = await (await request.get("/sul")).text();
    expect(html).toContain('data-testid="countdown-band"');
    expect(html).toContain("Falta pouco para o Natal");
    expect(html).toContain('href="/sul/busca"');
    const days = html.match(/data-testid="countdown-days"[^>]*>(\d+)</)?.[1];
    expect(["02", "01"]).toContain(days); // 2 days 3 h 4 min at the config, a little less now
    expect(html).toMatch(/Faltam \d+ dias?, \d+ horas? e \d+ minutos?/);
  });

  test("a band whose moment has already passed is not on the page at all", async ({ page, request }) => {
    await page.goto("/sul");
    await expect(page.locator("#natal")).toHaveCount(1);
    await expect(page.locator("#passou")).toHaveCount(0);
    expect(await (await request.get("/sul")).text()).not.toContain("Já passou");
  });

  test("on screen it shows the live digits of the browser's clock, labelled dias, horas and min, and the button leads on", async ({ page }) => {
    await page.goto("/sul");
    const band = page.getByTestId("countdown-band");
    await expect(band).toBeVisible();
    for (const label of ["dias", "horas", "min"]) await expect(band.getByText(label, { exact: true })).toBeVisible();
    const read = await digits(page);
    const expected = countdownParts(ENDS, Date.now());
    const acceptable = [expected, countdownParts(ENDS, Date.now() - 2000)].map((p) => [two(p.days), two(p.hours), two(p.minutes)]);
    expect(acceptable).toContainEqual(read);
    await expect(page.getByTestId("countdown-cta")).toHaveAttribute("href", "/sul/busca");
    await expect(page.getByTestId("countdown-digits")).toHaveAttribute("aria-hidden", "true");
    await expect(page.getByTestId("countdown-sentence")).toContainText(/^Faltam /);
  });

  test("the minutes tick down by themselves, on the minute, and the whole band is gone when the moment comes", async ({ page }) => {
    // The browser's clock starts 2 h 10 min 30 s before the end; the server renders with the real one (the band is far from over there).
    await page.clock.install({ time: ENDS - (2 * 3_600_000 + 10 * 60_000 + 30_000) });
    await page.goto("/sul");
    await expect(page.getByTestId("countdown-band")).toBeVisible();
    await expect.poll(() => digits(page)).toEqual(["00", "02", "10"]);
    await page.clock.fastForward(31_000); // 2 h 09 min 59 s left: the minute flipped
    await expect.poll(() => digits(page)).toEqual(["00", "02", "09"]);
    await page.clock.fastForward(30_000); // 2 h 09 min 29 s: still the same minute
    await expect.poll(() => digits(page)).toEqual(["00", "02", "09"]);
    await page.clock.fastForward(9 * 60_000); // 2 h 00 min 29 s
    await expect.poll(() => digits(page)).toEqual(["00", "02", "00"]);
    await page.clock.fastForward(2 * 3_600_000 + 60_000); // past the end
    await expect(page.getByTestId("countdown-band")).toHaveCount(0);
    await expect(page.locator("#natal")).toHaveCount(0);
  });

  test("it stays a slim strip, never the page's headline: about 60 px tall on a desktop, 80 on a phone, the button always inside the screen", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/sul");
    const band = page.getByTestId("countdown-band");
    await expect(band).toBeVisible();
    expect((await band.boundingBox())!.height).toBeLessThanOrEqual(72);
    for (const width of [768, 390, 360]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(async () => (await band.boundingBox())!.height).toBeLessThanOrEqual(width >= 640 ? 72 : 96);
      const cta = (await page.getByTestId("countdown-cta").boundingBox())!;
      expect(cta.x + cta.width).toBeLessThanOrEqual(width);
    }
  });

  test("on a phone nothing runs off the screen and the digits stay on one row", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/sul");
    const digitsBox = page.getByTestId("countdown-digits");
    await expect(digitsBox).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const tops = await page.evaluate(() => ["days", "hours", "minutes"].map((k) => Math.round(document.querySelector(`[data-testid="countdown-${k}"]`)!.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
  });
});
