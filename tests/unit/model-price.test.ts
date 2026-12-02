import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { parseCustomizerForm } from "@/lib/admin/customizer-form";
import { shownPrice } from "@/lib/customization/price";
import { ModelPrice } from "@/components/customization/ModelPrice";
import { validateCustomizer, type Customizer } from "@/lib/site-config/schema";

const base: Customizer = { id: "cz-1", slug: "natal-em-familia", name: "Natal em família", source: { store: "use-sul", collectionId: 154424 }, fields: [], previewMode: "mockupWithTextSummary", active: true, version: 1 };
const form = (entries: Record<string, string>) => ({ get: (name: string) => (name in entries ? entries[name] : null) });
const parse = (entries: Record<string, string>, current: Customizer = base) => parseCustomizerForm(form({ name: "Natal em família", ...entries }), current, { store: "use-sul" }, { slugLocked: false });
const NOW = new Date("2026-12-02T12:00:00-03:00");

describe("preço mostrado na página do modelo (R18)", () => {
  test("sem preço no modelo, a página não mostra preço; com preço, mostra o do modelo", () => {
    expect(shownPrice(base, NOW, {})).toBeNull();
    expect(shownPrice({ ...base, price: "129.90" }, NOW, {})).toEqual({ price: "129.90", promotionalPrice: null });
  });

  test("com a compra direta valendo, mostra o preço que a INK vai receber, com o promocional só dentro da janela", () => {
    const direct = { enabled: true, price: "109.90", promoPrice: "99.90", promoStartsAt: "2026-12-01T00:00", promoEndsAt: "2026-12-10T00:00" };
    const model = { ...base, price: "129.90", directPurchase: direct };
    expect(shownPrice(model, NOW, {})).toEqual({ price: "109.90", promotionalPrice: "99.90" });
    expect(shownPrice(model, new Date("2026-12-11T12:00:00-03:00"), {})).toEqual({ price: "109.90", promotionalPrice: null });
    // A chave de só solicitação desliga a compra direta: cai no preço do modelo.
    expect(shownPrice(model, NOW, { PERSONALIZACAO_SO_SOLICITACAO: "on" })).toEqual({ price: "129.90", promotionalPrice: null });
    expect(shownPrice({ ...base, directPurchase: direct }, NOW, { PERSONALIZACAO_SO_SOLICITACAO: "on" })).toBeNull();
  });

  test("a marcação diz a peça, o valor em reais e, na promoção, o antigo riscado", () => {
    const plain = renderToStaticMarkup(createElement(ModelPrice, { product: "Camiseta", shown: { price: "129.90", promotionalPrice: null } }));
    expect(plain).toContain("Camiseta personalizada");
    expect(plain).toContain("<strong>R$ 129,90</strong>");
    expect(plain).not.toMatch(/<s[ >]/);
    const promo = renderToStaticMarkup(createElement(ModelPrice, { product: "Camiseta", shown: { price: "129.90", promotionalPrice: "119.90" } }));
    expect(promo).toMatch(/<s[^>]*>R\$ 129,90<\/s>/);
    expect(promo).toContain("<strong>R$ 119,90</strong>");
  });

  test("o painel guarda o preço como a INK recebe, recusa o que não é preço, limpa quando vazio e ignora um formulário sem o campo", () => {
    expect(parse({ price: "129,90" })).toMatchObject({ errors: [], patch: { price: "129.90" } });
    expect(parse({ price: "R$ 129,90" }).patch.price).toBe("129.90");
    expect(parse({ price: "abc" }).errors).toEqual([expect.stringContaining("129,90")]);
    expect(parse({ price: "" }).patch).toHaveProperty("price", undefined);
    // Um formulário aberto antes do campo existir não apaga o preço do modelo.
    expect(parse({}, { ...base, price: "129.90" }).patch).not.toHaveProperty("price");
  });

  test("o contrato aceita um preço no formato da INK e recusa o resto", () => {
    const ok = (price: unknown) => validateCustomizer({ ...base, active: false, price } as Customizer, "sul").ok;
    expect(ok("129.90")).toBe(true);
    expect(ok(undefined)).toBe(true);
    expect(ok("129,90")).toBe(false);
    expect(ok("129.9")).toBe(false);
    expect(ok(129.9)).toBe(false);
  });
});
