import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { HeroLink } from "@/components/home/HeroLink";
import { RegionHero } from "@/components/home/RegionHero";
import { designLink } from "@/lib/catalog/design-page";
import type { HeroFamilyCard } from "@/lib/home";
import type { BannerConfig } from "@/lib/editorial/banners";

/**
 * The home's opening links to its products straight to INK while the design's own page is closed (src/lib/catalog/design-page.ts), and to the page
 * when it is open. Rendered on the server, as the home is: what matters is the anchor that reaches the browser.
 */
const INK = "https://www.usesul.com.br/usesul/product/porto-alegre-origem-rs";
const PAGE = "/sul/rs/porto-alegre/ponto-de-origem";
const binding = { storeProductUrl: INK, inkProductId: "42", price: 109.9 };
const place = { pagePath: PAGE, familyId: "ponto-de-origem", familyName: "Ponto de Origem", cityName: "Porto Alegre", uf: "RS" };
const card = (env: Record<string, string>): HeroFamilyCard => ({ familyId: "ponto-de-origem", familyName: "Ponto de Origem", cityName: "Porto Alegre", uf: "RS", imageUrl: "https://img.example/42.jpg", price: "R$ 109,90", ...designLink(binding, place, env) });
const hrefs = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);

describe("HeroLink", () => {
  test("given a tracked INK product, when drawn, then it is a plain anchor to INK; without tracking it is the storefront's own link", () => {
    expect(renderToStaticMarkup(createElement(HeroLink, { href: INK, track: { productId: "42", sourceSection: "hero_product" }, children: "x" }))).toBe(`<a href="${INK}">x</a>`);
    expect(renderToStaticMarkup(createElement(HeroLink, { href: PAGE, children: "x" }))).toContain(`href="${PAGE}"`);
  });
});

describe("the opening's product cards", () => {
  const hero = (variant: "feature" | undefined, env: Record<string, string>) =>
    renderToStaticMarkup(
      createElement(RegionHero, { region: "sul", cityCount: 100, trio: [card(env)], config: {} as BannerConfig, backdrop: null, ...(variant ? { variant, slides: [{ product: card(env), image: null }] } : {}) }),
    );

  for (const variant of [undefined, "feature"] as const) {
    test(`given the design page closed (${variant ?? "three cards"}), when the hero is drawn, then its product cards go to INK and none to the storefront page`, () => {
      const links = hrefs(hero(variant, {}));
      expect(links).toContain(INK);
      expect(links).not.toContain(PAGE);
    });

    test(`given the design page open (${variant ?? "three cards"}), when the hero is drawn, then its product cards go to the storefront page`, () => {
      const links = hrefs(hero(variant, { DESIGN_PAGE: "on" }));
      expect(links).toContain(PAGE);
      expect(links).not.toContain(INK);
    });
  }
});
