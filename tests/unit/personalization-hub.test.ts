import { afterEach, describe, expect, test, vi } from "vitest";
import { listablePersonalizationModels, personalizationCards } from "@/lib/customization/hub";
import type { Customizer, PublishedBundle, ScopeDoc } from "@/lib/site-config/schema";

const T = "1793300715844-02b539b5-caf7-4e18-b9cf-0a245d34827c";
const media = { "img-placa": { src: "/m/placa.webp", width: 800, height: 800 }, "img-natal": { src: "/m/natal.webp", width: 800, height: 800 } } as unknown as PublishedBundle["media"];
const model = (over: Partial<Customizer>): Customizer => ({
  id: "cz", slug: "x", name: "X", source: { store: "use-sul", collectionId: 1 }, fields: [], previewMode: "mockupWithTextSummary", active: true, version: 1,
  studioArts: [{ label: "A", versions: [{ templateId: T }] }], pageMockup: { assetId: "img-placa", alt: "", decorative: false }, ...over,
});
const doc = (customizers: Customizer[]) => ({ scope: "sul", customizers }) as unknown as ScopeDoc;

describe("the personalization page", () => {
  afterEach(() => vi.unstubAllEnvs());
  test("lists the active shirt models, with the art editor or as a request, in the panel's order, each with the price of its model", () => {
    vi.stubEnv("PERSONALIZACAO_SO_SOLICITACAO", "on");
    const cards = personalizationCards(doc([
      model({ id: "cz-natal", slug: "natal-em-familia", name: "Natal em família", description: "Com o sobrenome", pageMockup: { assetId: "img-natal", alt: "Camiseta Natal", decorative: false }, price: "129.90", directPurchase: { enabled: true, price: "109.90" } }),
      model({ id: "cz-placa", slug: "placa", name: "Placa da sua cidade", price: "129.90", directPurchase: { enabled: false, price: "109.90" } }),
      model({ id: "cz-bairro", slug: "seu-bairro", name: "Seu bairro", studioArts: undefined, fields: [{ key: "bairro", label: "Bairro", type: "text", required: true, maxLength: 60, position: 1 }] }),
    ]), media, "sul");
    expect(cards).toEqual([
      { id: "cz-natal", href: "/sul/personalizar/natal-em-familia", title: "Natal em família", description: "Com o sobrenome", cta: "Personalizar", price: "R$ 129,90", image: { src: "/m/natal.webp", width: 800, height: 800, alt: "Camiseta Natal" } },
      { id: "cz-placa", href: "/sul/personalizar/placa", title: "Placa da sua cidade", cta: "Personalizar", price: "R$ 129,90", image: { src: "/m/placa.webp", width: 800, height: 800, alt: "Placa da sua cidade" } },
      { id: "cz-bairro", href: "/sul/personalizar/seu-bairro", title: "Seu bairro", cta: "Solicitar", image: { src: "/m/placa.webp", width: 800, height: 800, alt: "Seu bairro" } },
    ]);
    // O modelo sem preço preenchido (o "Seu bairro" aqui) não mostra preço; nada de "fullPrice" fora de promoção.
    expect(cards[2]).not.toHaveProperty("price");
    expect(cards.some((c) => "fullPrice" in c)).toBe(false);
  });
  test("com a compra direta valendo o card mostra o preço da INK (com a promoção na janela), e a chave de só solicitação volta ao preço do modelo", () => {
    const direct = { enabled: true, price: "109.90", promoPrice: "99.90", promoStartsAt: "2026-12-01T00:00", promoEndsAt: "2026-12-10T00:00" };
    const d = doc([model({ id: "cz-natal", slug: "natal", name: "Natal", price: "129.90", directPurchase: direct })]);
    const inside = new Date("2026-12-02T12:00:00-03:00");
    expect(personalizationCards(d, media, "sul", inside)[0]).toMatchObject({ price: "R$ 99,90", fullPrice: "R$ 109,90" });
    expect(personalizationCards(d, media, "sul", new Date("2026-12-11T12:00:00-03:00"))[0]).toMatchObject({ price: "R$ 109,90" });
    vi.stubEnv("PERSONALIZACAO_SO_SOLICITACAO", "on");
    const [card] = personalizationCards(d, media, "sul", inside);
    expect(card).toMatchObject({ price: "R$ 129,90" });
    expect(card).not.toHaveProperty("fullPrice");
  });
  test("leaves out what would be a broken or foreign card", () => {
    const left = personalizationCards(doc([
      model({ id: "off", active: false }),
      model({ id: "caneca", source: { kind: "umapenca", articleKind: "caneca" } as Customizer["source"] }), // stays on "Outros artigos"
      model({ id: "no-image", pageMockup: undefined }),
      model({ id: "lost-image", pageMockup: { assetId: "gone", alt: "", decorative: false } }),
    ]), media, "sul");
    expect(left).toEqual([]);
    expect(personalizationCards(doc([model({})]), media, "norte")).toEqual([]);
  });
  test("the cards and the list the search reads are the same models", () => {
    const d = doc([model({ id: "a" }), model({ id: "b", studioArts: undefined }), model({ id: "c", active: false })]);
    expect(listablePersonalizationModels(d, media, "sul").map((m) => m.model.id)).toEqual(personalizationCards(d, media, "sul").map((c) => c.id));
  });
});
