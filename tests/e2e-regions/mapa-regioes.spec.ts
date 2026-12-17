import { expect, test, type Page } from "@playwright/test";
import { REGION_THEME } from "../../src/lib/theme/region-theme";

// The interactive map (/mapa) with Norte and Centro-Oeste launched (tests/e2e-regions/fixtures/published.json): ONE map with the three regions, each in
// its own colour, every tap resolved to the region of its state. The Sul-only behaviour (the default server: nothing else launched) is tests/e2e/mapa.spec.ts.
// WebGL: headless Chromium needs the software renderer or every canvas stays blank.
test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] } });

async function abrir(page: Page) {
  await page.goto("/mapa");
  await page.waitForFunction(() => window.__mapa?.loaded(), null, { timeout: 60_000 });
  await parado(page);
}
async function parado(page: Page) {
  await page.waitForFunction(() => window.__mapa && !window.__mapa.isMoving() && window.__mapa.areTilesLoaded(), null, { timeout: 30_000 });
  await page.waitForTimeout(300);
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
/** The states whose label is actually on screen (collisions applied): `queryRenderedFeatures` only returns the symbols that were placed. */
const rotulados = (page: Page) =>
  page.evaluate(() => [...new Set(window.__mapa!.queryRenderedFeatures({ layers: ["uf-rotulo-sigla", "uf-rotulo-com", "uf-rotulo-pequeno"] }).map((f) => String(f.properties.uf)))].sort());
const COM_ROTULO = ["AC", "AM", "AP", "GO", "MS", "MT", "PA", "PR", "RO", "RR", "RS", "SC", "TO"];
const zoom = (page: Page) => page.evaluate(() => window.__mapa!.getZoom());
/** Where the camera must never REST: the swap of labels for cities (4.72 – 4.86) and the fade of the state to paper (5.6 – 6.0), see estilo.ts. */
const foraDasFaixas = (z: number) => !((z > 4.72 && z < 4.86) || (z > 5.6 && z < 6.0));
const corDaRegiao = (page: Page) => page.evaluate(() => getComputedStyle(document.querySelector("aside")!.parentElement!).getPropertyValue("--region-primary").trim());

test.describe("mapa das origens: Sul, Norte e Centro-Oeste juntos", () => {
  test("opens with the three regions in the key, the totals of all of them and each region's states in its own colour", async ({ page }) => {
    await abrir(page);
    await expect(painel(page).getByRole("heading", { name: "Mapa das origens" })).toBeVisible();
    const chaves = painel(page).getByRole("list", { name: "Regiões no mapa" });
    for (const nome of ["Sul", "Norte", "Centro-Oeste"]) await expect(chaves.getByRole("button", { name: new RegExp(`^${nome}`) })).toBeVisible();
    // 1,191 + 450 + 467 cities when the three are whole.
    await expect(painel(page)).toContainText(/2\.[01]\d\d cidades/);
    // The layers of each region carry that region's colour, taken from the theme.
    for (const [layer, region] of [["uf-com-sul", "sul"], ["uf-com-norte", "norte"], ["uf-com-centro-oeste", "centro-oeste"]] as const) {
      const cor = await page.evaluate((l) => JSON.stringify(window.__mapa!.getPaintProperty(l, "fill-color")), layer);
      expect(cor).toContain(REGION_THEME[region].primary);
    }
    // And every state of every region is a shape of its region.
    const regioes = await page.evaluate(() => Object.fromEntries(window.__mapa!.querySourceFeatures("ufs").map((f) => [String(f.properties.uf), f.properties.r])));
    expect(regioes).toMatchObject({ PR: "sul", RS: "sul", PA: "norte", AM: "norte", GO: "centro-oeste", MT: "centro-oeste" });
  });

  test("far out every state with designs has its label, and the Federal District (a dot of a state) never takes the place of Goiás's", async ({ page }) => {
    await abrir(page);
    expect(await rotulados(page)).toEqual(COM_ROTULO);
  });

  test("a tap on a Norte state opens ITS panel, linked to /norte, in the Norte's colour, and the camera rests clear of the transition bands", async ({ page }) => {
    await abrir(page);
    await tocarUf(page, "PA");
    await expect(painel(page).getByRole("heading", { name: "Pará" })).toBeVisible();
    await expect(painel(page).getByRole("link", { name: "Ver as camisetas de Pará" })).toHaveAttribute("href", "/norte/pa");
    expect(await corDaRegiao(page)).toBe(REGION_THEME.norte.primary);
    expect(foraDasFaixas(await zoom(page))).toBe(true);
    // Cities exist at this zoom (the first, Belém, is the state's showcase).
    expect(await zoom(page)).toBeGreaterThanOrEqual(4.9);
    await expect(painel(page).getByRole("button", { name: "Belém" })).toBeVisible();
  });

  test("a Centro-Oeste state links to /centro-oeste and wears its colour; going back to the whole map drops the region's colour", async ({ page }) => {
    await abrir(page);
    await tocarUf(page, "GO");
    await expect(painel(page).getByRole("link", { name: "Ver as camisetas de Goiás" })).toHaveAttribute("href", "/centro-oeste/go");
    expect(await corDaRegiao(page)).toBe(REGION_THEME["centro-oeste"].primary);
    await painel(page).getByRole("button", { name: "Ver o mapa todo" }).click();
    await expect(painel(page).getByRole("heading", { name: "Mapa das origens" })).toBeVisible();
    // Nothing picked, three regions: the brand's own ink, not any one region's.
    expect(await corDaRegiao(page)).toBe("#000000");
  });

  test("searching a Norte city loads ITS designs from the Norte endpoint and zooms to it", async ({ page }) => {
    await abrir(page);
    const antes = await zoom(page);
    await busca(page).fill("belem");
    const resposta = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/cidades/norte/pa/belem");
    await page.getByRole("option", { name: /Belém/ }).first().click();
    expect((await resposta).status()).toBe(200);
    await expect(painel(page).getByRole("heading", { name: /Belém/ })).toBeVisible();
    await expect(painel(page).getByRole("link", { name: "Ver tudo de Belém" })).toHaveAttribute("href", "/norte/pa/belem");
    await parado(page);
    expect(await zoom(page)).toBeGreaterThanOrEqual(8);
    expect(await zoom(page)).toBeGreaterThan(antes + 2);
    expect(await corDaRegiao(page)).toBe(REGION_THEME.norte.primary);
  });

  test("searching a Centro-Oeste city does the same with the Centro-Oeste endpoint", async ({ page }) => {
    await abrir(page);
    await busca(page).fill("goiania");
    const resposta = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/cidades/centro-oeste/go/goiania");
    await page.getByRole("option", { name: /Goiânia/ }).first().click();
    expect((await resposta).status()).toBe(200);
    await expect(painel(page).getByRole("link", { name: "Ver tudo de Goiânia" })).toHaveAttribute("href", "/centro-oeste/go/goiania");
  });

  test("a Federal District administrative region has no dot but the search finds it: the camera frames the DF, its outline marks it and its designs load", async ({ page }) => {
    await abrir(page);
    await busca(page).fill("ceilandia"); // no accent, like people type it
    const resposta = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/cidades/centro-oeste/df/ceilandia");
    await page.getByRole("option", { name: /Ceilândia/ }).click();
    expect((await resposta).status()).toBe(200);
    await parado(page);
    await expect(painel(page).getByRole("heading", { name: /Ceilândia/ })).toBeVisible();
    await expect(painel(page)).toContainText("Região Administrativa");
    await expect(painel(page).getByRole("link", { name: "Ver tudo de Ceilândia" })).toHaveAttribute("href", "/centro-oeste/df/ceilandia");
    expect(await corDaRegiao(page)).toBe(REGION_THEME["centro-oeste"].primary);
    // The DF (0.5 square degrees) framed like a city, not closer; the Distrito Federal's own outline is what lights up, since no dot does.
    const z = await zoom(page);
    expect(z).toBeGreaterThan(7.5);
    expect(z).toBeLessThanOrEqual(8.45);
    const contornos = await page.evaluate(() => window.__mapa!.queryRenderedFeatures({ layers: ["uf-selecao-centro-oeste"] }).map((f) => String(f.properties.uf)));
    expect(new Set(contornos)).toEqual(new Set(["DF"]));
    // ... and a search that finds a place is no longer "nothing here".
    await busca(page).fill("taguatinga");
    // (There is a Taguatinga in Tocantins too: the list tells them apart by the state.)
    await expect(page.getByRole("option", { name: "Taguatinga DF" })).toBeVisible();
    await expect(page.getByRole("option", { name: "Taguatinga TO" })).toBeVisible();
  });

  test("the one municipality without a position (Boa Esperança do Norte, MT) is found too, and the camera frames its state", async ({ page }) => {
    await abrir(page);
    await busca(page).fill("boa esperanca do norte");
    await page.getByRole("option", { name: /Boa Esperança do Norte/ }).click();
    await parado(page);
    await expect(painel(page).getByRole("heading", { name: /Boa Esperança do Norte/ })).toBeVisible();
    const z = await zoom(page);
    expect(z).toBeGreaterThanOrEqual(4.9); // Mato Grosso, resting where its cities show
    expect(foraDasFaixas(z)).toBe(true);
  });

  test("a state the store does not cover (Bahia) still says so and points to \"Quero minha cidade\" in the first region", async ({ page }) => {
    await abrir(page);
    await tocarUf(page, "BA");
    await expect(painel(page).getByRole("heading", { name: "Bahia" })).toBeVisible();
    await expect(painel(page).getByRole("link", { name: "Quero minha cidade" })).toHaveAttribute("href", "/sul/minha-cidade");
  });

  test("the municipal borders of every region arrive after the first frame and are drawn in their region's colour", async ({ page }) => {
    const respostas = ["sul", "norte", "centro-oeste"].map((r) => page.waitForResponse((x) => new URL(x.url()).pathname === `/api/mapa/${r}/divisas`));
    await abrir(page);
    for (const r of await Promise.all(respostas)) expect(r.status()).toBe(200);
    // The borders are drawn from zoom 4.4 on, so the source only holds tiles once the camera is that close: go to each region and look for ITS borders.
    for (const [regiao, centro] of [["sul", [-51.5, -27.5]], ["norte", [-52, -4]], ["centro-oeste", [-52, -15]]] as const) {
      await page.evaluate((c) => window.__mapa!.jumpTo({ zoom: 5, center: [c[0], c[1]] }), centro);
      await parado(page);
      await expect.poll(() => page.evaluate((r) => window.__mapa!.querySourceFeatures("divisas").filter((f) => f.properties.r === r).length, regiao), { timeout: 20_000 }).toBeGreaterThan(0);
    }
  });

  test("'Ver o mapa todo' after tapping a state frames the whole map again, as it opened (a fitBounds after an easeTo with padding stacked both)", async ({ page }) => {
    await abrir(page);
    const aberto = await zoom(page);
    await tocarUf(page, "PA");
    expect(await zoom(page)).toBeGreaterThan(aberto + 1);
    await painel(page).getByRole("button", { name: "Ver o mapa todo" }).click();
    await parado(page);
    expect(Math.abs((await zoom(page)) - aberto)).toBeLessThan(0.1);
  });

  test("a region of the key takes the map to that region", async ({ page }) => {
    await abrir(page);
    const todo = await zoom(page);
    await painel(page).getByRole("list", { name: "Regiões no mapa" }).getByRole("button", { name: /^Sul/ }).click();
    await parado(page);
    // The Sul alone fills the screen: closer than the three together, and with cities to show.
    expect(await zoom(page)).toBeGreaterThan(todo + 1);
    await expect(painel(page).getByRole("heading", { name: "Mapa das origens" })).toBeVisible();
  });
});

test.describe("mapa das origens (celular): três regiões", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test("the biggest states are framed where their cities show (a phone would fit Amazonas at ~3.8, with none), clear of the transition bands", async ({ page }) => {
    await abrir(page);
    expect(await zoom(page)).toBeLessThan(3.5); // the three regions in 390 px: states only
    // Two lines per state do not fit this close together: initials only, but all 13 (PR, SC and RS are ~24 px apart), and not DF on top of Goiás.
    expect(await rotulados(page)).toEqual(COM_ROTULO);
    const aberto = await zoom(page);
    for (const uf of ["AM", "MT", "PA"]) {
      await painel(page).getByRole("button", { name: "Ver o mapa todo" }).click();
      await parado(page);
      await tocarUf(page, uf);
      const z = await zoom(page);
      expect(z, uf).toBeGreaterThanOrEqual(4.9);
      expect(foraDasFaixas(z), `${uf} at ${z}`).toBe(true);
    }
    // And back out: the three regions fill the screen again (never the minimum zoom the stacked padding used to land on).
    await painel(page).getByRole("button", { name: "Ver o mapa todo" }).click();
    await parado(page);
    expect(await zoom(page)).toBeGreaterThanOrEqual(aberto - 0.1);
    expect(await zoom(page)).toBeLessThan(3.5);
  });
});
