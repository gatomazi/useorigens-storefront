import { describe, expect, test } from "vitest";
import { inkProductUrl, parseCustomizerForm } from "@/lib/admin/customizer-form";
import { personalizationCards, personalizationCta } from "@/lib/customization/hub";
import { customizerHref } from "@/lib/site-config/pages";
import { resolveCustomizerCard } from "@/lib/site-config/resolve";
import { INK_PRODUCT_URL, validateCustomizer, type Customizer, type PublishedBundle, type ScopeDoc, type Section } from "@/lib/site-config/schema";
import { destinationHref } from "@/lib/site-config/sources";

const INK = "https://loja.useorigens.com.br/useorigens/product/natal-em-familia-universitario";
const media = { "img-natal": { src: "/m/natal.webp", width: 800, height: 800 } } as unknown as PublishedBundle["media"];
const model = (over: Partial<Customizer> = {}): Customizer => ({
  id: "cz-universitario", slug: "natal-universitario", name: "Natal em família Universitário", source: { store: "use-sul", collectionId: 1 }, fields: [],
  previewMode: "mockupWithTextSummary", active: true, version: 1, pageMockup: { assetId: "img-natal", alt: "Camiseta Natal", decorative: false }, ...over,
});
const doc = (customizers: Customizer[]) => ({ scope: "sul", customizers }) as unknown as ScopeDoc;

describe("a model whose personalisation lives at INK", () => {
  test("its address is the INK product; without one, the storefront's own page", () => {
    expect(customizerHref("sul", model({ inkUrl: INK }))).toBe(INK);
    expect(customizerHref("sul", model())).toBe("/sul/personalizar/natal-universitario");
  });

  test("the card of the personalization page goes straight to INK and invites to personalize, even without art editor or fields", () => {
    const [card] = personalizationCards(doc([model({ inkUrl: INK })]), media, "sul");
    expect(card).toMatchObject({ id: "cz-universitario", href: INK, cta: "Personalizar" });
    expect(personalizationCta(model({ inkUrl: INK }))).toBe("Personalizar");
    expect(personalizationCta(model())).toBe("Solicitar");
  });

  test("the first card of a carousel and a campaign button follow the same address", () => {
    const section = { customizerCard: { customizerId: "cz-universitario", title: "Natal", button: "Personalizar" } } as unknown as Section;
    expect(resolveCustomizerCard(section, doc([model({ inkUrl: INK })]), media, "sul")?.href).toBe(INK);
    expect(resolveCustomizerCard(section, doc([model()]), media, "sul")?.href).toBe("/sul/personalizar/natal-universitario");

    const dest = { kind: "customizer", customizerId: "cz-universitario" } as const;
    const links = { customizerSlug: () => "natal-universitario", customizerInkUrl: () => INK };
    expect(destinationHref(dest, links, "sul")).toBe(INK);
    expect(destinationHref(dest, { customizerSlug: () => "natal-universitario" }, "sul")).toBe("/sul/personalizar/natal-universitario");
    expect(destinationHref(dest, { customizerSlug: () => null, customizerInkUrl: () => INK }, "sul")).toBeNull(); // switched off: no link, as before
  });

  test("a model at INK is active without a picture of its own (it takes the product's); any other active model still needs its mockup", () => {
    expect(validateCustomizer(model({ inkUrl: INK, pageMockup: undefined }), "sul").ok).toBe(true);
    expect(validateCustomizer(model({ pageMockup: undefined }), "sul").ok).toBe(false);
  });

  test("a caneca or ecobag (Uma Penca) is never personalised at INK", () => {
    const caneca = model({ source: { kind: "umapenca", articleKind: "caneca" } as Customizer["source"] });
    expect(validateCustomizer(caneca, "sul").ok).toBe(true);
    expect(validateCustomizer({ ...caneca, inkUrl: INK }, "sul").ok).toBe(false);
    const form = { get: (n: string) => ({ name: "Canecas", source_origin: "umapenca:caneca", ink_url: INK })[n] ?? null };
    expect(parseCustomizerForm(form, model({ inkUrl: INK }), { store: "use-sul" }, { slugLocked: true }).patch.inkUrl).toBeUndefined();
  });

  test("only a product of the store is accepted as the address", () => {
    expect(validateCustomizer(model({ inkUrl: INK }), "sul").ok).toBe(true);
    for (const bad of ["http://loja.useorigens.com.br/useorigens/product/x", "https://outra-loja.com.br/useorigens/product/x", "https://loja.useorigens.com.br/useorigens", "https://loja.useorigens.com.br/useorigens/product/x?utm=1", "/sul/personalizar/x"]) {
      expect(validateCustomizer(model({ inkUrl: bad }), "sul").ok, bad).toBe(false);
      expect(INK_PRODUCT_URL.test(bad), bad).toBe(false);
    }
  });
});

describe("the model editor's address field", () => {
  const form = (entries: Record<string, string>) => ({ get: (name: string) => (name in entries ? entries[name]! : null) });
  const region = { store: "use-sul" as const };

  test("cleans what the owner pastes: trailing slash, campaign tail, upper case host", () => {
    expect(inkProductUrl(`${INK}/`)).toBe(INK);
    expect(inkProductUrl(`${INK}?utm_source=x#topo`)).toBe(INK);
    expect(inkProductUrl("HTTPS://LOJA.USEORIGENS.COM.BR/useorigens/product/natal-em-familia-universitario")).toBe(INK);
    expect(inkProductUrl("https://www.usesul.com.br/usesul/product/x")).toBeNull();
    expect(inkProductUrl("natal")).toBeNull();
  });

  test("saves it, clears it when emptied, and a form without the field never touches it", () => {
    const current = model({ inkUrl: INK });
    expect(parseCustomizerForm(form({ name: "N", ink_url: `${INK}/` }), model(), region, { slugLocked: true }).patch.inkUrl).toBe(INK);
    expect(parseCustomizerForm(form({ name: "N", ink_url: "" }), current, region, { slugLocked: true }).patch.inkUrl).toBeUndefined();
    expect(parseCustomizerForm(form({ name: "N" }), current, region, { slugLocked: true }).patch).not.toHaveProperty("inkUrl");
    const bad = parseCustomizerForm(form({ name: "N", ink_url: "https://exemplo.com/x" }), current, region, { slugLocked: true });
    expect(bad.errors.some((e) => e.includes("Endereço da INK inválido"))).toBe(true);
  });
});
