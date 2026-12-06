import { defineConfig } from "@playwright/test";

/**
 * The design's own page CLOSED (the production default, `DESIGN_PAGE` unset; src/lib/catalog/design-page.ts): the page redirects to INK, the home's hero goes
 * straight to INK and the sitemap does not list it. The main suite (playwright.config.ts) runs with `DESIGN_PAGE=on` to keep covering the page itself.
 * One `next dev` per folder: run this AFTER (not together with) the other suites.
 *   npm run test:design-page
 */
const port = 3260;

export default defineConfig({
  testDir: "tests/e2e-design-page",
  timeout: 60_000,
  retries: 0,
  use: { baseURL: `http://localhost:${port}` },
  webServer: {
    command: `npx next dev -p ${port}`,
    url: `http://localhost:${port}/sul`,
    // Never reuse: a server left running by another suite carries ITS environment (the page open), and this suite would pass or fail for the wrong reason.
    reuseExistingServer: false,
    timeout: 120_000,
    // Same real (non-secret) IDs and strict consent gate as playwright.config.ts: every test that grants consent mocks `window.fbq` first. DESIGN_PAGE is left unset.
    env: { NEXT_PUBLIC_META_PIXEL_ID: "1558923262073052", NEXT_PUBLIC_GA_MEASUREMENT_ID: "G-8GYTEJ1F77", NEXT_PUBLIC_MEASUREMENT_REQUIRES_CONSENT: "true" },
  },
});
