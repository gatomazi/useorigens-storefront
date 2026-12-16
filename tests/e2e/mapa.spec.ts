import { expect, test, type Page } from "@playwright/test";

// The interactive map (/mapa) is WebGL: headless Chromium needs the software renderer or every canvas stays blank.
test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] } });

declare global {
  interface Window {
    __mapa?: {
      loaded(): boolean;
      isMoving(): boolean;
      areTilesLoaded(): boolean;
      getZoom(): number;
      jumpTo(o: { zoom: number; center: [number, number] }): void;
      panBy(offset: [number, number], o: { duration: number }): void;
      project(c: [number, number]): { x: number; y: number };
      querySourceFeatures(s: string): { properties: Record<string, unknown>; geometry: { coordinates: [number, number] } }[];
    };
  }
}

async function abrir(page: Page) {
  await page.goto("/mapa");
  await page.waitForFunction(() => window.__mapa?.loaded(), null, { timeout: 60_000 });
  await parado(page);
}
async function parado(page: Page) {
  await page.waitForFunction(() => window.__mapa && !window.__mapa.isMoving() && window.__mapa.areTilesLoaded(), null, { timeout: 30_000 });
  await page.waitForTimeout(300);
}
/** Far out, where only the states are drawn (zoom depends on the screen: a phone is 390 px wide). Centred so that every state tapped below is on screen. */
async function afastar(page: Page) {
  // On a phone the bottom sheet covers the lower part of the map: slide the picture up into what is left above it (a pan, not `padding`: that
  // one stays on the camera and the next fitBounds would add its own on top).
  await page.evaluate(() => {
    const celular = window.innerWidth < 900;
    window.__mapa?.jumpTo({ zoom: celular ? 2.9 : 4.0, center: [-52, -20] });
    if (celular) window.__mapa?.panBy([0, Math.round(document.querySelector("aside")!.getBoundingClientRect().height / 2)], { duration: 0 });
  });
  await parado(page);
}
async function tocarUf(page: Page, uf: string) {
  const ponto = await page.evaluate((uf) => {
    const m = window.__mapa!;
    const f = m.querySourceFeatures("ufs-rotulos").find((x) => x.properties.uf === uf)!;
    return m.project(f.geometry.coordinates);
  }, uf);
  await page.mouse.click(ponto.x, ponto.y);
  await parado(page);
}
const painel = (page: Page) => page.getByRole("complementary", { name: "Detalhes do que está no mapa" });
const busca = (page: Page) => page.getByRole("combobox", { name: "Buscar cidade" });

test.describe("mapa das origens", () => {
  test("opens with the panel, the totals and the map drawn", async ({ page }) => {
    await abrir(page);
    await expect(painel(page).getByRole("heading", { name: "Mapa das origens" })).toBeVisible();
    await expect(painel(page)).toContainText(/\d[\d.]* cidades · \d[\d.]* modelos/);
    await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
    // A prototype nobody links to stays out of search results.
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("far out, tapping a state picks it and goes to it; a hidden cluster never intercepts the tap", async ({ page }) => {
    await abrir(page);
    await afastar(page);
    const antes = await page.evaluate(() => window.__mapa!.getZoom());
    await tocarUf(page, "RS");
    await expect(painel(page).getByRole("heading", { name: "Rio Grande do Sul" })).toBeVisible();
    await expect(painel(page)).toContainText(/497 cidades/);
    await expect(painel(page).getByRole("link", { name: "Ver as camisetas de Rio Grande do Sul" })).toHaveAttribute("href", "/sul/rs");
    // The camera went to the state (it would be ~1 zoom level in if a cluster had been expanded instead; it is a state fit, near 6).
    const depois = await page.evaluate(() => window.__mapa!.getZoom());
    expect(depois).toBeGreaterThan(antes + 1.5);
    expect(depois).toBeLessThan(7.5);
  });

  test("a state without designs says so and points to 'Quero minha cidade'", async ({ page }) => {
    await abrir(page);
    await afastar(page);
    await tocarUf(page, "SP");
    await expect(painel(page).getByRole("heading", { name: "São Paulo" })).toBeVisible();
    await expect(painel(page)).toContainText("Ainda não temos camisetas");
    await expect(painel(page).getByRole("link", { name: "Quero minha cidade" })).toHaveAttribute("href", "/sul/minha-cidade");
  });

  test("a city picked from the state shows its designs, each ending in INK, and the page of the city", async ({ page }) => {
    await abrir(page);
    await afastar(page);
    await tocarUf(page, "RS");
    await painel(page).getByRole("button", { name: "Gramado" }).click();
    await expect(painel(page).getByRole("heading", { name: /Gramado/ })).toBeVisible();
    const cards = painel(page).locator("ul a[href^='http']");
    await expect(cards.first()).toBeVisible({ timeout: 20_000 });
    expect(await cards.count()).toBeGreaterThanOrEqual(4);
    // Every card leaves the site for the store's own commerce host (the journey's verified purchase URL), never an internal page.
    for (const href of await cards.evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).href))) expect(new URL(href).hostname).not.toBe("localhost");
    await expect(painel(page).getByRole("link", { name: "Ver tudo de Gramado" })).toHaveAttribute("href", "/sul/rs/gramado");
    // The picked city is highlighted on the map and landed unclustered.
    await parado(page);
    const zoom = await page.evaluate(() => window.__mapa!.getZoom());
    expect(zoom).toBeGreaterThanOrEqual(8);
  });

  test("the borders between the municipalities arrive after the first paint and are drawn over the state", async ({ page }) => {
    const resposta = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/mapa/sul/divisas");
    await abrir(page);
    expect((await resposta).status()).toBe(200);
    await expect.poll(() => page.evaluate(() => window.__mapa!.querySourceFeatures("divisas").length), { timeout: 20_000 }).toBeGreaterThan(0);
    // The map is in the region's palette: the warm ground of the Sul, not a grey.
    const chao = await page.evaluate(() => (window.__mapa as unknown as { getPaintProperty(l: string, p: string): unknown }).getPaintProperty("fundo", "background-color"));
    expect(chao).toBe("#ece4d4");
  });

  test("searching a city by name (without accents) and picking it opens its panel and zooms the map to it", async ({ page }) => {
    await abrir(page);
    const antes = await page.evaluate(() => window.__mapa!.getZoom());
    await busca(page).fill("sao leopoldo");
    const opcao = page.getByRole("option", { name: /São Leopoldo/ });
    await expect(opcao).toBeVisible();
    await opcao.click();
    await expect(painel(page).getByRole("heading", { name: /São Leopoldo/ })).toBeVisible();
    await parado(page);
    expect(await page.evaluate(() => window.__mapa!.getZoom())).toBeGreaterThanOrEqual(8);
    expect(await page.evaluate(() => window.__mapa!.getZoom())).toBeGreaterThan(antes + 2);
    // The field is cleared and the list is gone: the city is the picture.
    await expect(busca(page)).toHaveValue("");
    await expect(page.getByRole("listbox")).toHaveCount(0);
  });

  test("the keyboard drives the search: arrows move, Enter picks, and a name that is not there offers 'Quero minha cidade'", async ({ page }) => {
    await abrir(page);
    await busca(page).fill("gra");
    await expect(page.getByRole("option").first()).toHaveAccessibleName(/Gramado/);
    await busca(page).press("ArrowDown");
    await expect(page.getByRole("option", { selected: true })).toHaveAccessibleName(/Gramado dos Loureiros|Gramado Xavier/);
    await busca(page).press("Enter");
    await expect(painel(page).getByRole("heading", { name: /Gramado/ })).toBeVisible();
    await busca(page).fill("xyzzy");
    await expect(painel(page).getByRole("link", { name: "Quero minha cidade" })).toHaveAttribute("href", "/sul/minha-cidade");
  });

  test("'Fechar' and 'Ver a região toda' go back to the opening panel", async ({ page }) => {
    await abrir(page);
    await afastar(page);
    await tocarUf(page, "SC");
    await expect(painel(page).getByRole("heading", { name: "Santa Catarina" })).toBeVisible();
    await painel(page).getByRole("button", { name: "Fechar" }).click();
    await expect(painel(page).getByRole("heading", { name: "Mapa das origens" })).toBeVisible();
    await tocarUf(page, "PR");
    await painel(page).getByRole("button", { name: "Ver a região toda" }).click();
    await expect(painel(page).getByRole("heading", { name: "Mapa das origens" })).toBeVisible();
  });
});

test.describe("mapa das origens no celular", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the panel is a sheet at the bottom and the map keeps the rest of the screen", async ({ page }) => {
    await abrir(page);
    const caixa = await painel(page).boundingBox();
    expect(caixa).not.toBeNull();
    expect(Math.round(caixa!.y + caixa!.height)).toBe(844);
    expect(caixa!.width).toBe(390);
    expect(caixa!.y).toBeGreaterThan(844 * 0.45);
    await afastar(page);
    await tocarUf(page, "RS");
    await expect(painel(page).getByRole("heading", { name: "Rio Grande do Sul" })).toBeVisible();
    const aberto = await painel(page).boundingBox();
    expect(aberto!.height).toBeLessThanOrEqual(844 * 0.53);
    // No horizontal scroll from the page itself.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test("the search takes the whole screen while it has focus, 'Cancelar' gives the map back, and picking a city zooms to it", async ({ page }) => {
    await abrir(page);
    await busca(page).click();
    await busca(page).fill("gram");
    await expect(page.getByRole("option").first()).toBeVisible();
    // Matches sit above the keyboard: the sheet is the full height while the field is focused.
    const cheio = await painel(page).boundingBox();
    expect(cheio!.y).toBe(0);
    expect(Math.round(cheio!.height)).toBe(844);
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(busca(page)).toHaveValue("");
    const folha = await painel(page).boundingBox();
    expect(folha!.y).toBeGreaterThan(844 * 0.45);

    await busca(page).click();
    await busca(page).fill("gramado");
    await page.getByRole("option", { name: /^Gramado RS/ }).click();
    await expect(painel(page).getByRole("heading", { name: /Gramado/ })).toBeVisible();
    await parado(page);
    expect(await page.evaluate(() => window.__mapa!.getZoom())).toBeGreaterThanOrEqual(8);
    // Back to the sheet (not full screen) once the field lost focus.
    expect((await painel(page).boundingBox())!.height).toBeLessThanOrEqual(844 * 0.53);
  });
});
