import { describe, expect, test } from "vitest";
import { parseProductName, resolveCity } from "@/lib/catalog/parse";
import { product } from "./fixtures";

function cityDesign(name: string) {
  const parsed = parseProductName(name);
  if (parsed.kind !== "city-design") throw new Error(`expected city-design for "${name}"`);
  return parsed;
}

describe("parseProductName", () => {
  test("given a standard pipe name, when parsed, then family, variant, title and UF are extracted", () => {
    const parsed = cityDesign("Tijucas | Traço SC");
    expect(parsed).toMatchObject({ family: "traco", variant: "base", title: "Tijucas", uf: "SC" });
  });

  test("given a Sul coordinates name without UF, when parsed, then UF is null", () => {
    expect(cityDesign("Tijucas | Coordenadas")).toMatchObject({ family: "coordenadas", uf: null });
  });

  test("given Norte-style Feito Em with UF, when parsed, then UF comes from the suffix", () => {
    expect(cityDesign("Feito Em Xambioá - TO")).toMatchObject({ family: "feito-em", title: "Xambioá", uf: "TO" });
  });

  test("given Sul-style Feito em without UF, when parsed, then UF is null", () => {
    expect(cityDesign("Feito em Tijucas do Sul")).toMatchObject({ family: "feito-em", title: "Tijucas do Sul", uf: null });
  });

  test("given an Origem variant label, when parsed, then the variant key is normalized", () => {
    expect(cityDesign("Pato Branco | Origem Regional PR")).toMatchObject({ family: "ponto-de-origem", variant: "regional" });
  });

  test("given feminine and masculine custom labels, when parsed, then both collapse to one key", () => {
    expect(cityDesign("Reserva do Iguaçu | Origem Personalizada PR").variant).toBe("personalizado");
    expect(cityDesign("Amurel | Origem Personalizado SC").variant).toBe("personalizado");
  });

  test("given a UF embedded in the label, when parsed, then the UF is lifted out of the variant", () => {
    const parsed = cityDesign("Canabarro | Origem RS Personalizado");
    expect(parsed).toMatchObject({ variant: "personalizado", uf: "RS" });
  });

  test("given Pin names (model 9), when parsed, then they are the Pin family with the city as title and the UF after the label", () => {
    expect(cityDesign("Curitiba | Pin PR")).toMatchObject({ family: "pin", variant: "base", title: "Curitiba", uf: "PR" });
    expect(cityDesign("Conquista D'Oeste | Pin MT")).toMatchObject({ family: "pin", variant: "base", title: "Conquista D'Oeste", uf: "MT" });
    expect(cityDesign("SCIA | Pin DF")).toMatchObject({ family: "pin", variant: "base", title: "SCIA", uf: "DF" });
    expect(cityDesign("Sol Nascente/Pôr do Sol | Pin DF")).toMatchObject({ family: "pin", title: "Sol Nascente/Pôr do Sol", uf: "DF" });
  });

  test("given Ruas names (model 10), when parsed, then they are the Ruas family with the city as title and the UF after the label", () => {
    expect(cityDesign("Blumenau | Ruas SC")).toMatchObject({ family: "ruas", variant: "base", title: "Blumenau", uf: "SC" });
    expect(cityDesign("Conquista D'Oeste | Ruas MT")).toMatchObject({ family: "ruas", variant: "base", title: "Conquista D'Oeste", uf: "MT" });
    expect(cityDesign("SCIA | Ruas DF")).toMatchObject({ family: "ruas", variant: "base", title: "SCIA", uf: "DF" });
  });

  test("given Essencia, when parsed, then it is kept as unclassified and never assigned to a family", () => {
    expect(parseProductName("Curitibaninha Paranaense | Essencia PR").kind).toBe("unclassified");
  });

  test("given art prints, pockets, state lines and DDD products, when parsed, then they are other merchandise", () => {
    for (const name of ["Gaúcho de Pedra", "Capivara da Praia — Pocket", "Made in Acre Clean", "TO | Minimal", "Marajó | 091", "Tijucas | São Sebastião"]) {
      expect(parseProductName(name).kind).toBe("other");
    }
  });
});

describe("resolveCity", () => {
  test("given a UF-less Feito em unique within the Sul, when resolved, then the city is found", () => {
    const parsed = cityDesign("Feito em Tijucas");
    const result = resolveCity(parsed, product("Feito em Tijucas"));
    expect(result).toMatchObject({ ok: true, city: { name: "Tijucas", uf: "SC" } });
  });

  test("given a UF-less name that exists in two Sul states, when resolved, then it is ambiguous and not guessed", () => {
    const parsed = cityDesign("Feito em Turvo");
    expect(resolveCity(parsed, product("Feito em Turvo"))).toMatchObject({ ok: false, reason: "ambiguous-city" });
  });

  test("given the same name with an explicit UF, when resolved, then the stated UF wins", () => {
    const parsed = cityDesign("Turvo | Traço SC");
    expect(resolveCity(parsed, product("Turvo | Traço SC"))).toMatchObject({ ok: true, city: { uf: "SC" } });
  });

  test("given a UF outside the store's region, when resolved, then it is rejected", () => {
    const parsed = cityDesign("Curitiba | Traço PR");
    const wrongStore = product("Curitiba | Traço PR", { storeKey: "use-norte" });
    expect(resolveCity(parsed, wrongStore)).toMatchObject({ ok: false, reason: "uf-mismatch" });
  });

  test("given a gentilic, when resolved, then the municipality comes from the first tag", () => {
    const parsed = cityDesign("Tijuquense | Gentilico SC");
    expect(resolveCity(parsed, product("Tijuquense | Gentilico SC", { tags: ["tijucas"] }))).toMatchObject({
      ok: true,
      city: { name: "Tijucas" },
    });
  });

  test("given a locality with the parent city in the tag, when resolved, then it binds to the municipality as a locality", () => {
    const parsed = cityDesign("Praia Paraíso | Origem Localidade RS");
    const result = resolveCity(parsed, product("Praia Paraíso | Origem Localidade RS", { tags: ["Torres"] }));
    expect(result).toMatchObject({ ok: true, city: { name: "Torres", uf: "RS" }, localityLabel: "Praia Paraíso" });
  });

  test("given a locality with no resolvable parent, when resolved, then it is not found and never invented as a city", () => {
    const parsed = cityDesign("Votouro | Origem Localidade RS");
    expect(resolveCity(parsed, product("Votouro | Origem Localidade RS"))).toMatchObject({ ok: false, reason: "city-not-found" });
  });

  describe("a municipality ADDED as a tag (the generic tags stay)", () => {
    const GENERIC = "Camiseta Regional com Identidade";

    test("given a custom art whose title is not a municipality, when the municipality is a later tag, then it binds as a locality of it", () => {
      const name = "New Hope | Origem Personalizado RS";
      const result = resolveCity(cityDesign(name), product(name, { tags: [GENERIC, "Nova Esperança do Sul"] }));
      expect(result).toMatchObject({ ok: true, city: { name: "Nova Esperança do Sul", uf: "RS" }, localityLabel: "New Hope" });
    });

    test("given the municipality tag written without accents or case, when resolved, then it still binds", () => {
      const name = "New Hope | Origem Personalizado RS";
      expect(resolveCity(cityDesign(name), product(name, { tags: [GENERIC, "nova esperanca do sul"] }))).toMatchObject({ ok: true, city: { name: "Nova Esperança do Sul" } });
    });

    test("given only the generic tag, when resolved, then it is still not found (never invented as a city)", () => {
      const name = "New Hope | Origem Personalizado RS";
      expect(resolveCity(cityDesign(name), product(name, { tags: [GENERIC] }))).toMatchObject({ ok: false, reason: "city-not-found" });
    });

    test("given a tag that is a municipality of ANOTHER state, when resolved, then it does not count (Nova Esperança is in PR, the art says RS)", () => {
      const name = "New Hope | Origem Personalizado RS";
      expect(resolveCity(cityDesign(name), product(name, { tags: [GENERIC, "Nova Esperança"] }))).toMatchObject({ ok: false, reason: "city-not-found" });
    });

    test("given two municipality tags, when resolved, then the first one wins (the old first-tag rule is unchanged)", () => {
      const name = "Praia Paraíso | Origem Localidade RS";
      expect(resolveCity(cityDesign(name), product(name, { tags: ["Torres", "Nova Esperança do Sul"] }))).toMatchObject({ city: { name: "Torres" } });
    });

    test("given the Coordenadas of a place that is not a municipality, when the municipality is a tag, then it binds as a locality too", () => {
      const name = "Enseada do Brito | Coordenadas SC";
      const result = resolveCity(cityDesign(name), product(name, { tags: [GENERIC, "Palhoça"] }));
      expect(result).toMatchObject({ ok: true, city: { name: "Palhoça", uf: "SC" }, localityLabel: "Enseada do Brito" });
    });

    test("given a family that is not Origem or Coordenadas, when it has a municipality tag, then the tag is not used", () => {
      const name = "Feito em Tocantins";
      expect(resolveCity(cityDesign(name), product(name, { tags: [GENERIC, "Palhoça"] }))).toMatchObject({ ok: false });
    });
  });

  test("given Pin products in the single store (scoped to the name's UF), when resolved, then city and DF administrative regions bind like any family", () => {
    const resolve = (name: string, uf: string) => resolveCity(cityDesign(name), product(name), [uf]);
    expect(resolve("Curitiba | Pin PR", "PR")).toMatchObject({ ok: true, city: { name: "Curitiba", uf: "PR" } });
    expect(resolve("Conquista D'Oeste | Pin MT", "MT")).toMatchObject({ ok: true, city: { uf: "MT" } });
    expect(resolve("SCIA | Pin DF", "DF")).toMatchObject({ ok: true, city: { name: "Brasília" }, localityLabel: "SCIA", localityId: expect.any(String) });
    expect(resolve("Sol Nascente/Pôr do Sol | Pin DF", "DF")).toMatchObject({ ok: true, city: { name: "Brasília" }, localityId: expect.any(String) });
  });

  test("given Ruas products in the single store (scoped to the name's UF), when resolved, then city and DF administrative regions bind like any family", () => {
    const resolve = (name: string, uf: string) => resolveCity(cityDesign(name), product(name), [uf]);
    expect(resolve("Blumenau | Ruas SC", "SC")).toMatchObject({ ok: true, city: { name: "Blumenau", uf: "SC" } });
    expect(resolve("Conquista D'Oeste | Ruas MT", "MT")).toMatchObject({ ok: true, city: { uf: "MT" } });
    expect(resolve("SCIA | Ruas DF", "DF")).toMatchObject({ ok: true, city: { name: "Brasília" }, localityLabel: "SCIA", localityId: expect.any(String) });
  });

  test("given a Federal District administrative region, when resolved, then it is a locality of Brasília", () => {
    const parsed = cityDesign("Taguatinga | Origem DF");
    const result = resolveCity(parsed, product("Taguatinga | Origem DF", { storeKey: "use-centro" }));
    expect(result).toMatchObject({ ok: true, city: { name: "Brasília" }, localityLabel: "Taguatinga" });
  });
});
