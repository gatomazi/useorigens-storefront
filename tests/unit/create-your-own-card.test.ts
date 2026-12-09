import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { CreateYourOwnCard } from "@/components/umapenca/CreateYourOwnCard";
import type { CreateYourOwnCard as Card } from "@/lib/umapenca/customizer-cards";

const card = (over: Partial<Card> = {}): Card => ({ id: "cz", href: "/sul/personalizar/seu-bairro", title: "Seu bairro", image: { src: "/m/b.webp", width: 800, height: 800, alt: "Camiseta Seu bairro" }, ...over });
const html = (c: Card, cta?: string) => renderToStaticMarkup(createElement(CreateYourOwnCard, { card: c, sizes: "50vw", ...(cta ? { cta } : {}) }));

describe("the personalization card", () => {
  test("says its own button and tells screen readers the same; a card without a price shows none", () => {
    const out = html(card({ cta: "Solicitar" }), "Crie a sua");
    expect(out).toMatch(/uppercase[^>]*>Solicitar<\/span>/); // the button of a product card (CardButton), not a text link
    expect(out).not.toContain("→");
    expect(out).not.toContain("Crie a sua");
    expect(out).toContain('aria-label="Seu bairro. Solicitar: ');
    expect(out).not.toContain("R$");
  });
  test("shows the model's price like a product's, struck out inside a promotion, and tells screen readers the price", () => {
    const plain = html(card({ cta: "Solicitar", price: "R$ 129,90" }));
    expect(plain).toContain("R$ 129,90");
    expect(plain).not.toMatch(/<s[ >]/);
    expect(plain).toContain(" R$ 129,90.\"");
    const promo = html(card({ cta: "Personalizar", price: "R$ 119,90", fullPrice: "R$ 129,90" }));
    expect(promo).toMatch(/<s[^>]*>R\$ 129,90<\/s>/);
    expect(promo).toContain("De R$ 129,90 por R$ 119,90.");
  });
  test("a card without words of its own keeps the page's (Outros artigos)", () => {
    expect(html(card(), "Crie a sua")).toMatch(/uppercase[^>]*>Crie a sua<\/span>/);
  });
});
