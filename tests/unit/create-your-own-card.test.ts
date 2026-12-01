import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { CreateYourOwnCard } from "@/components/umapenca/CreateYourOwnCard";
import type { CreateYourOwnCard as Card } from "@/lib/umapenca/customizer-cards";

const card = (over: Partial<Card> = {}): Card => ({ id: "cz", href: "/sul/personalizar/seu-bairro", title: "Seu bairro", image: { src: "/m/b.webp", width: 800, height: 800, alt: "Camiseta Seu bairro" }, ...over });
const html = (c: Card, cta?: string) => renderToStaticMarkup(createElement(CreateYourOwnCard, { card: c, sizes: "50vw", ...(cta ? { cta } : {}) }));

describe("the personalization card", () => {
  test("says its own button, never a price, and tells screen readers the same", () => {
    const out = html(card({ cta: "Solicitar" }), "Crie a sua");
    expect(out).toContain("Solicitar →");
    expect(out).not.toContain("Crie a sua");
    expect(out).toContain('aria-label="Seu bairro. Solicitar: ');
    expect(out).not.toContain("R$");
  });
  test("a card without words of its own keeps the page's (Outros artigos)", () => {
    expect(html(card(), "Crie a sua")).toContain("Crie a sua →");
  });
});
