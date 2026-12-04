import { describe, expect, test, vi } from "vitest";
import { nearbyPlaces, NEAR_SHOWN, type NearPayload } from "@/lib/search/near-you";
import { nearCityPhoto, nearPayload } from "@/lib/search/near";

const catalog = vi.hoisted(() => ({ covered: new Set<string>(), image: undefined as string | undefined, found: true }));
vi.mock("@/lib/catalog/resolver", () => ({ resolveCity: () => (catalog.found ? { families: [{ primary: { imageUrl: catalog.image } }] } : null) }));
vi.mock("@/lib/catalog/repository", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/catalog/repository")>()),
  getCatalog: () => ({ syncedAt: `t${catalog.covered.size}`, coveredLocalityIds: () => catalog.covered }),
}));

const ids = (list: { id: string }[]) => list.map((c) => c.id);

describe("Perto de você: the closest places of a region, worked out from the region's table", () => {
  test("given the Sul's own table, then a point in Florianópolis answers Florianópolis first and two more, and a point far from the region answers nothing", () => {
    catalog.covered = new Set();
    const sul = nearPayload("sul");
    const here = nearbyPlaces(sul, -27.5954, -48.548);
    expect(here.length).toBe(NEAR_SHOWN);
    expect(here[0]).toMatchObject({ name: "Florianópolis", uf: "SC", slug: "florianopolis" });
    expect(new Set(ids(here)).size).toBe(NEAR_SHOWN);
    expect(nearbyPlaces(sul, -23.5505, -46.6333)).toEqual([]); // São Paulo: more than 60 km from every border of the Sul
    expect(nearbyPlaces(sul, 91, 0)).toEqual([]);
    expect(nearbyPlaces(sul, Number.NaN, -50)).toEqual([]);
  });

  test("given the shape of the payload, then it is the region's municipalities only, with a centroid and a radius, and nothing of a visitor", () => {
    catalog.covered = new Set();
    const sul = nearPayload("sul");
    expect(sul.v).toBe(1);
    expect(sul.cities.length).toBeGreaterThan(1100);
    expect(sul.cities.every((r) => /^\d{7}$/.test(r[0]) && ["PR", "SC", "RS"].includes(r[2]) && r[6] > 0)).toBe(true);
    const poa = sul.cities.find((r) => r[1] === "Porto Alegre")!;
    expect(poa[2]).toBe("RS");
    expect(poa[3]).toBe("porto-alegre");
    expect(poa[4]).toBeLessThan(-29.9);
    expect(JSON.stringify(sul)).not.toMatch(/cookie|email|visitor/i);
  });

  test("given a catalog that covers only some places, then a place without products is never suggested", () => {
    catalog.covered = new Set(["4205407"]); // Florianópolis only
    const sul = nearPayload("sul");
    expect(sul.cities.map((r) => r[1])).toEqual(["Florianópolis"]);
    expect(nearbyPlaces(sul, -27.5954, -48.548).map((c) => c.name)).toEqual(["Florianópolis"]);
    catalog.covered = new Set();
  });

  test("given the Centro-Oeste, then Brasília answers for the whole Federal District (its administrative regions have no centroid)", () => {
    catalog.covered = new Set();
    const co = nearPayload("centro-oeste");
    expect(co.cities.some((r) => r[0].startsWith("df-ra"))).toBe(false);
    expect(nearbyPlaces(co, -15.7939, -47.8828)[0]).toMatchObject({ name: "Brasília", uf: "DF" });
  });

  test("given a hand-made table, then the places come closest first and an id missing from the table is ignored", () => {
    const payload: NearPayload = {
      v: 1, region: "sul", geradoEm: "2026-12-04",
      cities: [
        ["1", "Perto", "RS", "perto", -30.0, -51.0, 5],
        ["2", "Meio", "RS", "meio", -30.1, -51.0, 5],
        ["3", "Longe", "RS", "longe", -30.3, -51.0, 5],
        ["4", "Mais longe", "RS", "mais-longe", -30.5, -51.0, 5],
      ],
    };
    expect(nearbyPlaces(payload, -30.0, -51.0).map((c) => c.name)).toEqual(["Perto", "Meio", "Longe"]);
  });
});

describe("Perto de você: the photo of the city's shirt (from the city's own data, never from the search)", () => {
  test("given an INK product photo, then it is the answer; anything else (a caneca's imgix photo, another host) or an unknown city is none", () => {
    catalog.found = true;
    catalog.image = "https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/main_image/a.jpg";
    expect(nearCityPhoto("sul", "sc", "florianopolis")).toBe(catalog.image);
    catalog.image = "https://umapenca.imgix.net/430103/43c5c881.jpg?auto=compress";
    expect(nearCityPhoto("sul", "SC", "florianopolis")).toBeNull();
    catalog.image = "https://evil.example/product_v2/x.jpg";
    expect(nearCityPhoto("sul", "SC", "florianopolis")).toBeNull();
    catalog.image = undefined;
    expect(nearCityPhoto("sul", "SC", "florianopolis")).toBeNull();
    catalog.found = false;
    expect(nearCityPhoto("sul", "SC", "nao-existe")).toBeNull();
  });
});
