import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { megaMenu, MEGA_LABEL, OTHERS_ID } from "@/lib/catalog/mega-menu";
import type { CollectionRecord } from "@/lib/catalog/collections";
import type { NavItemData } from "@/lib/site-config/navigation";
import type { ScopeDoc } from "@/lib/site-config/schema";

// The showcase of cities comes from the catalog; this test is about the menu's hierarchy, not about which cities the region shows.
vi.mock("@/lib/catalog/city-journey", () => ({
  journeyPicks: () => [
    { name: "Porto Alegre", uf: "RS", slug: "porto-alegre" },
    { name: "Caxias do Sul", uf: "RS", slug: "caxias-do-sul" },
    { name: "Florianópolis", uf: "SC", slug: "florianopolis" },
  ],
}));

const rec = (id: number, name: string, position: number, ids: string[], over: Partial<CollectionRecord> = {}): CollectionRecord => ({
  id, name, slug: name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "-"), position, isAvailable: true, reportedProductCount: ids.length, matchedCount: ids.length, merchCount: ids.length, cityDesignCount: 0, memberIds: ids, allMemberIds: ids, ...over,
});
const range = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
const ref = (collectionId: number) => ({ store: "use-sul" as const, collectionId });
const states: NavItemData[] = [
  { label: "Rio Grande do Sul", href: "/sul/rs", badge: "RS", detail: "497 cidades", trackState: { state: "RS", region: "sul" } },
  { label: "Santa Catarina", href: "/sul/sc", badge: "SC", detail: "295 cidades", trackState: { state: "SC", region: "sul" } },
];

describe("the desktop's big menu: categories and what is inside them", () => {
  let dir: string;
  let filePath: string;
  const env = process.env;
  const write = (collections: CollectionRecord[]) => writeFile(filePath, JSON.stringify({ version: 2, stores: { "use-sul": { commerceStoreKey: "use-sul", syncedAt: "t", catalogSyncedAt: "c", totalCount: collections.length, collections } } }));
  const doc = (extra: Record<string, unknown> = {}): ScopeDoc =>
    ({ scope: "sul", collections: { enabled: [], stateCategories: [ref(1), ref(2), ref(3), ref(4)], descriptions: [{ ...ref(2), text: "Estampas dos estados" }], ...extra } }) as unknown as ScopeDoc;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "mega-menu-"));
    filePath = path.join(dir, "collections-snapshot.json");
    process.env = { ...env, CATALOG_SNAPSHOT_DIR: dir };
    await write([
      rec(1, "Seu Lugar", 1, range(1000, 1010), { merchCount: 0, cityDesignCount: 11 }), // made of city designs: its panel is the states
      rec(2, "Da Nossa Terra", 2, range(1, 10)),
      rec(3, "Fala Daqui", 3, range(20, 30)),
      rec(4, "Do Nosso Jeito", 4, range(40, 45)),
      rec(10, "Identidade", 10, ["1", "2", "3", "4", "20"]), // 4 with Da Nossa Terra, 1 with Fala Daqui
      rec(11, "Dizeres", 11, ["21", "22", "23", "1"]), // 3 with Fala Daqui, 1 with Da Nossa Terra
      rec(12, "Pré-treino Raiz", 12, ["900", "901", "902"]), // shares nothing with any category
      rec(13, "Natal", 13, ["1", "2", "3"]), // an occasion: the strip, never inside a category
      rec(14, "Kids", 14, ["41", "42", "43"]),
      rec(15, "Novidades", 15, ["1", "20", "40"]),
    ]);
  });
  afterEach(async () => {
    process.env = env;
    await rm(dir, { recursive: true, force: true });
  });

  test("given the region's categories, then the menu lists them in the region's order with their description, and the city-made one as the states", () => {
    const menu = megaMenu("sul", doc(), states, filePath)!;
    expect(menu.label).toBe(MEGA_LABEL);
    expect(menu.categories.map((c) => [c.id, c.kind, c.detail ?? null])).toEqual([
      ["seu-lugar", "places", null],
      ["da-nossa-terra", "collection", "Estampas dos estados"],
      ["fala-daqui", "collection", null],
      ["do-nosso-jeito", "collection", null],
      [OTHERS_ID, "collection", null],
    ]);
    const places = menu.categories[0];
    if (places.kind !== "places") throw new Error("Seu Lugar must be the states");
    expect(places.places.map((p) => [p.uf, p.label, p.detail, p.cities.map((c) => c.href)])).toEqual([
      ["RS", "Rio Grande do Sul", "497 cidades", ["/sul/rs/porto-alegre", "/sul/rs/caxias-do-sul"]],
      ["SC", "Santa Catarina", "295 cidades", ["/sul/sc/florianopolis"]],
    ]);
  });

  test("given a subcategory, then it goes under the category it shares the most products with, and under none it shares nothing with: 'Mais coleções'", () => {
    const menu = megaMenu("sul", doc(), states, filePath)!;
    const subs = (id: string) => {
      const c = menu.categories.find((x) => x.id === id);
      return c?.kind === "collection" ? c.subcategories.map((s) => s.label) : null;
    };
    expect(subs("da-nossa-terra")).toEqual(["Identidade"]);
    expect(subs("fala-daqui")).toEqual(["Dizeres"]);
    expect(subs("do-nosso-jeito")).toEqual([]);
    expect(subs(OTHERS_ID)).toEqual(["Pré-treino Raiz"]); // a new collection is never left out of the menu
    const others = menu.categories.find((c) => c.id === OTHERS_ID);
    expect(others?.href).toBeNull(); // it has no page of its own
  });

  test("given occasions and publics (Natal, Kids, Novidades), then they are the line under the menu, in the sketch's order, and never inside a category", () => {
    const menu = megaMenu("sul", doc(), states, filePath)!;
    expect(menu.strip.map((l) => l.label)).toEqual(["Novidades", "Kids", "Natal"]);
    expect(menu.strip.every((l) => l.href.startsWith("/sul/colecoes/"))).toBe(true);
    const inside = menu.categories.flatMap((c) => (c.kind === "collection" ? c.subcategories.map((s) => s.label) : []));
    expect(inside).not.toContain("Natal");
    expect(inside).not.toContain("Kids");
  });

  test("given a tie in shared products, then the category that comes first wins", async () => {
    await write([
      rec(2, "Da Nossa Terra", 2, ["1", "2", "3"]),
      rec(3, "Fala Daqui", 3, ["4", "5", "6"]),
      rec(10, "Empatada", 10, ["1", "4", "7"]),
    ]);
    const menu = megaMenu("sul", doc({ stateCategories: [ref(2), ref(3)] }), [], filePath)!;
    const first = menu.categories[0];
    expect(first.kind === "collection" && first.subcategories.map((s) => s.label)).toEqual(["Empatada"]);
  });

  test("given nothing published or no category with a page, then there is no big menu and the header keeps its two dropdowns", () => {
    expect(megaMenu("sul", undefined, states, filePath)).toBeNull();
    expect(megaMenu("sul", doc({ stateCategories: [ref(999)] }), states, filePath)).toBeNull();
  });
});
