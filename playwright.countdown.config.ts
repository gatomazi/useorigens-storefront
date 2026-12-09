import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";
import { buildSeedBundle } from "./src/lib/site-config/seed";

/**
 * The "Contagem regressiva" band of the home (docs/admin/contagem-regressiva.md). The home is the config-driven one (`SITE_CONFIG_HOME=on`) over a
 * published bundle written here: the Sul seed with two countdown bands after the opening, one that ends in a few days and one that already ended (it must
 * never be drawn). One `next dev` per folder: run this AFTER (not together with) the other suites.
 *   npm run test:countdown
 */
const port = 3280;
const DAY = 86_400_000;
/** The live band ends 2 days, 3 hours and 4 minutes after the config is read (the spec reads it back from `COUNTDOWN_ENDS`). */
const ends = Date.now() + 2 * DAY + 3 * 3_600_000 + 4 * 60_000;
const past = Date.now() - 3_600_000;
const dir = path.join(tmpdir(), `use-origens-countdown-e2e-${port}`);

const band = (id: string, anchor: string, title: string, endsAt: number) => ({
  id, anchor, headingId: `${anchor}-title`, template: "campaign" as const, variant: "countdown" as const, active: true,
  title, subtitle: "Faça o seu pedido a tempo.",
  cta: { label: "Ver as camisetas", dest: { kind: "route" as const, path: "/sul/busca" } },
  countdownEndsAt: new Date(endsAt).toISOString().replace(/\.\d{3}Z$/, "Z"),
  appearance: { fill: { kind: "solid" as const, color: "#a8322d" as const }, focal: { mobile: { x: 50, y: 50 }, desktop: { x: 50, y: 50 } }, overlay: { preset: "none" as const } },
});

const bundle = buildSeedBundle({ metaPixelId: null, ga4MeasurementId: null });
const sections = bundle.docs.sul.home!.sections;
sections.splice(1, 0, band("e2e-natal", "natal", "Falta pouco para o Natal", ends), band("e2e-passou", "passou", "Já passou", past));
mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, "published.json"), JSON.stringify(bundle));
process.env.COUNTDOWN_ENDS = String(ends);

export default defineConfig({
  testDir: "tests/e2e-countdown",
  timeout: 90_000,
  retries: 0,
  use: { baseURL: `http://localhost:${port}` },
  webServer: {
    command: `npx next dev -p ${port}`,
    url: `http://localhost:${port}/sul`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { SITE_CONFIG_HOME: "on", SITE_CONFIG_DIR: dir, NEXT_PUBLIC_MEASUREMENT_REQUIRES_CONSENT: "true" },
  },
});
