import { describe, expect, test } from "vitest";
import { diffDocs } from "@/lib/admin/diff";
import { parseNavigationForm } from "@/lib/admin/navigation-form";
import { REGION_SLUGS } from "@/lib/geo/regions";
import { assembleNavigation, navData, validateNavigation, type NavBlockData, type NavigationConfig } from "@/lib/site-config/navigation";
import { workerBlocks } from "@/lib/site-config/navbar";
import { seedForEnv } from "@/lib/admin/publishing";
import { articleNavItems, articleThumbs } from "@/lib/umapenca/nav";
import { articlePagePath, type UmaPencaArticle, type UmaPencaSnapshot } from "@/lib/umapenca/types";

const article = (id: string, kind: UmaPencaArticle["kind"], title: string, extra: Partial<UmaPencaArticle> = {}): UmaPencaArticle => ({
  id, kind, title, description: "", url: `https://artigos.useorigens.com.br/${kind}/${id}.html`, imageUrl: `https://umapenca.imgix.net/${id}/x.jpg`,
  additionalImageUrls: [], price: 72.9, salePrice: null, color: null, ...extra,
});
const snapshot = (...articles: UmaPencaArticle[]): UmaPencaSnapshot => ({ version: 1, syncedAt: "2026-12-01T00:00:00.000Z", articles });
const SUL = { region: "sul" as const, uf: "RS" };

describe("the \"Artigos\" menu: one entry per kind the region has, each on its own page", () => {
  test("given canecas and ecobags of the Sul, then both are listed, in the kinds' order, each leading to its own page", () => {
    const snap = snapshot(article("1", "ecobag", "Ecobag Lá de Bagé | RS", SUL), article("2", "caneca", "Caneca Lá de Bagé | RS", SUL));
    expect(articleNavItems("sul", () => snap)).toEqual([{ label: "Canecas", href: "/sul/canecas" }, { label: "Ecobags", href: "/sul/ecobags" }]);
  });

  test("given a kind with nothing in the region, then it is left out (never a link to a 404), and a generic article counts for every region", () => {
    const snap = snapshot(article("1", "caneca", "Caneca Lá de Palmas | TO", { region: "norte", uf: "TO" }), article("2", "ecobag", "Ecobag Use Origens", { region: null }));
    expect(articleNavItems("sul", () => snap)).toEqual([{ label: "Ecobags", href: "/sul/ecobags" }]);
    expect(articleNavItems("norte", () => snap)).toEqual([{ label: "Canecas", href: "/norte/canecas" }, { label: "Ecobags", href: "/norte/ecobags" }]);
  });

  test("given no snapshot yet, then there is no menu", () => {
    expect(articleNavItems("sul", () => null)).toEqual([]);
    expect(articleNavItems("sul", () => snapshot())).toEqual([]);
  });

  test("given the same snapshot twice, then the answer is the memoised one; a new snapshot is read again", () => {
    const first = snapshot(article("1", "caneca", "Caneca Lá de Bagé | RS", SUL));
    const a = articleNavItems("sul", () => first);
    expect(articleNavItems("sul", () => first)).toBe(a);
    const next = snapshot(article("1", "caneca", "Caneca Lá de Bagé | RS", SUL), article("2", "ecobag", "Ecobag Lá de Bagé | RS", SUL));
    expect(articleNavItems("sul", () => next)).toHaveLength(2);
  });

  test("the page of a kind is /<region>/<plural>", () => {
    expect(articlePagePath("centro-oeste", "caneca")).toBe("/centro-oeste/canecas");
    expect(articlePagePath("norte", "ecobag")).toBe("/norte/ecobags");
  });
});

describe("the pictures of the \"Artigos\" group of the big menu", () => {
  const caneca = (n: number, extra: Partial<UmaPencaArticle> = {}) => article(`c${n}`, "caneca", `Caneca Lá de Bagé ${n} | RS`, { ...SUL, ...extra });
  const ecobag = (n: number, extra: Partial<UmaPencaArticle> = {}) => article(`e${n}`, "ecobag", `Ecobag Lá de Bagé ${n} | RS`, { ...SUL, ...extra });

  test("given canecas and ecobags, then the pictures alternate by kind (never all mugs) and each leads to its KIND's page, not to the Uma Penca store", () => {
    const snap = snapshot(caneca(1), caneca(2), caneca(3), ecobag(1), ecobag(2));
    const out = articleThumbs("sul", 14, () => snap);
    expect(out.map((t) => t.href)).toEqual(["/sul/canecas", "/sul/ecobags", "/sul/canecas", "/sul/ecobags", "/sul/canecas"]);
    expect(out[0]).toEqual({ name: "Caneca Lá de Bagé 1 | RS", href: "/sul/canecas", imageUrl: "https://umapenca.imgix.net/c1/x.jpg" });
    expect(out.some((t) => /artigos\.useorigens|umapenca\.com/.test(t.href))).toBe(false);
  });

  test("given a limit, a region, an article with no photo or no article at all, then only the region's photographed articles count, up to the limit", () => {
    const snap = snapshot(caneca(1), caneca(2, { region: "norte", uf: "TO" }), caneca(3, { imageUrl: "" }), ecobag(1), ecobag(2), ecobag(3));
    expect(articleThumbs("sul", 3, () => snap).map((t) => t.name)).toEqual(["Caneca Lá de Bagé 1 | RS", "Ecobag Lá de Bagé 1 | RS", "Ecobag Lá de Bagé 2 | RS"]);
    expect(articleThumbs("sul", 14, () => null)).toEqual([]);
    expect(articleThumbs("sul", 14, () => snapshot())).toEqual([]);
  });

  test("given the same snapshot twice, then the answer is the memoised one; a new snapshot is read again", () => {
    const first = snapshot(caneca(1));
    const a = articleThumbs("sul", 14, () => first);
    expect(articleThumbs("sul", 14, () => first)).toBe(a);
    expect(articleThumbs("sul", 14, () => snapshot(caneca(1), ecobag(1)))).toHaveLength(2);
  });
});

describe("the \"Artigos\" block of the menu", () => {
  const items = [{ label: "Canecas", href: "/sul/canecas" }, { label: "Ecobags", href: "/sul/ecobags" }];
  const doc = seedForEnv().docs.sul;
  const data = (articles = items) => navData({ region: "sul", doc, launched: REGION_SLUGS, coveredUfs: null, articles });

  test("given the defaults, then Artigos sits after Categorias and before the states, and the desktop dropdown has the same entries", () => {
    const nav = assembleNavigation("sul", undefined, data());
    expect(nav.blocks.map((b) => b.kind)).toEqual(["primary", "articles", "states", "regions"]);
    expect(nav.blocks.find((b) => b.kind === "articles")).toMatchObject({ label: "Artigos", items });
    expect(nav.articlesLabel).toBe("Artigos");
    expect(nav.articles).toEqual(items);
  });

  test("given the editor renames, moves or hides the block, then the dropdown and the phone menu follow", () => {
    const renamed = assembleNavigation("sul", { articlesBlock: { label: "Outros artigos", visible: true, order: 40 } }, data());
    expect(renamed.articlesLabel).toBe("Outros artigos");
    expect(renamed.blocks.at(-1)).toMatchObject({ kind: "articles", label: "Outros artigos" });
    const hidden = assembleNavigation("sul", { articlesBlock: { label: "Artigos", visible: false, order: 17 } }, data());
    expect(hidden.articles).toEqual([]);
    expect(hidden.blocks.some((b) => b.kind === "articles")).toBe(false);
  });

  test("given a region with no article at all, then there is no block and no dropdown", () => {
    const nav = assembleNavigation("sul", undefined, data([]));
    expect(nav.blocks.some((b) => b.kind === "articles")).toBe(false);
    expect(nav.articles).toEqual([]);
  });

  test("given the editor's form, then the block is read, validated and saved like the others", () => {
    const fields: Record<string, string> = {};
    for (const [key, order] of [["primaryBlock", "10"], ["categoriesBlock", "15"], ["articlesBlock", "17"], ["statesBlock", "20"], ["regionsBlock", "30"]] as const) Object.assign(fields, { [`${key}_label`]: key === "articlesBlock" ? "Artigos" : "Bloco", [`${key}_visible`]: "on", [`${key}_order`]: order });
    for (const d of ["styles", "speech", "states"]) Object.assign(fields, { [`link_${d}_label`]: d, [`link_${d}_visible`]: "on", [`link_${d}_order`]: "10" });
    const parsed = parseNavigationForm({ get: (k) => fields[k] ?? null }, "sul");
    expect(parsed.ok && parsed.value.articlesBlock).toEqual({ label: "Artigos", visible: true, order: 17 });
    const bad = parseNavigationForm({ get: (k) => (k === "articlesBlock_label" ? "" : (fields[k] ?? null)) }, "sul");
    expect(bad).toMatchObject({ ok: false });
    expect(!bad.ok && bad.errors.join(" ")).toContain("Bloco Artigos");
    // A form drawn before the block existed (a tab left open across a deploy) still saves: the block keeps its defaults.
    const old = parseNavigationForm({ get: (k) => (k.startsWith("articlesBlock") ? null : (fields[k] ?? null)) }, "sul");
    expect(old.ok && old.value.articlesBlock).toBeUndefined();
    expect(validateNavigation({ articlesBlock: { label: "Artigos", visible: true, order: 17 } }, "sul").ok).toBe(true);
    expect(validateNavigation({ articlesBlock: { label: "Artigos", visible: "yes", order: 17 } }, "sul").ok).toBe(false);
  });

  test("given a home section of canecas that is also a link of the bar, then \"Artigos\" replaces it (never \"Canecas\" twice), and it is back when the block is hidden or empty", () => {
    const withSection = structuredClone(doc);
    const template = withSection.home!.sections.find((x) => x.template === "product-carousel")!;
    withSection.home!.sections.splice(1, 0, { ...structuredClone(template), id: "custom-canecas", anchor: "colecao-canecas", title: "Canecas", active: true, source: { kind: "umapenca", articleKinds: ["caneca"], limit: 8 }, nav: { label: "Canecas" } });
    const labelsOf = (nav: ReturnType<typeof assembleNavigation>) => nav.primary.map((l) => l.label);
    const build = (config: NavigationConfig | undefined, articles = items) => assembleNavigation("sul", config, navData({ region: "sul", doc: withSection, launched: REGION_SLUGS, coveredUfs: null, articles }));
    // Shown: the section's own link steps out of the bar and of Comprar; the dropdown has the pages.
    const shown = build(undefined);
    expect(labelsOf(shown)).not.toContain("Canecas");
    expect(shown.blocks.find((b) => b.kind === "primary")?.items.map((i) => i.label) ?? []).not.toContain("Canecas");
    expect(shown.articles).toEqual(items);
    // Hidden by the editor, or nothing to list: the section's link is the only way in, so it stays.
    expect(labelsOf(build({ articlesBlock: { label: "Artigos", visible: false, order: 17 } }))).toContain("Canecas");
    expect(labelsOf(build(undefined, []))).toContain("Canecas");
  });

  test("given the block changed in the draft, then the publish review says so", () => {
    const published = structuredClone(doc);
    const draft = structuredClone(doc);
    draft.navigation = { articlesBlock: { label: "Artigos", visible: false, order: 17 } } satisfies NavigationConfig;
    expect(diffDocs(published, draft).some((c) => c.text.includes("bloco Artigos") && c.text.includes("oculto"))).toBe(true);
  });
});

describe("the payload the INK and Uma Penca headers read (`/api/navbar`)", () => {
  const block = (kind: NavBlockData["kind"], label: string, ...labels: string[]): NavBlockData => ({ kind, label, items: labels.map((l) => ({ label: l, href: `/sul/${l.toLowerCase()}` })) });
  const KNOWN = ["primary", "categories", "states", "regions"];

  test("given the dropdown (two or more kinds), then the \"articles\" block leaves the blocks: the Worker builds it from `site.articles` and refuses a kind it does not know", () => {
    const out = workerBlocks([block("primary", "Comprar", "Estilos"), block("categories", "Categorias", "Novidades"), block("articles", "Artigos", "Canecas", "Ecobags"), block("states", "Estados do Sul", "Paraná")], true);
    expect(out.map((b) => b.kind)).toEqual(["primary", "categories", "states"]);
    expect(out[0].items.map((i) => i.label)).toEqual(["Estilos"]);
    expect(out.every((b) => KNOWN.includes(b.kind))).toBe(true);
  });

  test("given a single kind (a plain link), then it is folded into Comprar: a block kind the Worker does not know would make it drop the whole `site`", () => {
    const out = workerBlocks([block("primary", "Comprar", "Estilos"), block("categories", "Categorias", "Novidades"), block("articles", "Artigos", "Canecas"), block("states", "Estados do Sul", "Paraná")], false);
    expect(out.map((b) => b.kind)).toEqual(["primary", "categories", "states"]);
    expect(out[0].items.map((i) => i.label)).toEqual(["Estilos", "Canecas"]);
    expect(out.every((b) => KNOWN.includes(b.kind))).toBe(true);
  });

  test("given a single kind and Comprar hidden, then the link takes its place as a \"primary\" block, with its own title and position", () => {
    const out = workerBlocks([block("categories", "Categorias", "Novidades"), block("articles", "Artigos", "Canecas"), block("states", "Estados do Sul", "Paraná")], false);
    expect(out.map((b) => [b.kind, b.label])).toEqual([["categories", "Categorias"], ["primary", "Artigos"], ["states", "Estados do Sul"]]);
  });

  test("given a link already in Comprar, then it is not listed twice; given no articles block, then the blocks are untouched", () => {
    const out = workerBlocks([block("primary", "Comprar", "Canecas"), block("articles", "Artigos", "Canecas")], false);
    expect(out[0].items.map((i) => i.label)).toEqual(["Canecas"]);
    const plain = [block("primary", "Comprar", "Estilos"), block("states", "Estados do Sul", "Paraná")];
    expect(workerBlocks(plain, true)).toEqual(plain);
    expect(workerBlocks(plain, false)).toEqual(plain);
  });
});
