import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArticleShelf } from "@/components/umapenca/ArticleShelf";
import { isRegionSlug, REGIONS } from "@/lib/geo/regions";
import { isRegionLaunched } from "@/lib/regions/launched";
import { storeCardButton } from "@/lib/site-config/cards";
import { umaPencaHoverPhotos } from "@/lib/umapenca/hover";
import { articleNavItems } from "@/lib/umapenca/nav";
import { articleCity, isArticleOfRegion } from "@/lib/umapenca/region";
import { readUmaPencaSnapshot } from "@/lib/umapenca/snapshot";
import { ARTICLE_KIND_LABELS, articlePagePath, type ArticleKind } from "@/lib/umapenca/types";

const SIZES = "(min-width: 1024px) 25vw, 50vw";

export function articleKindMetadata(region: string, kind: ArticleKind): Metadata {
  if (!isRegionSlug(region)) return {};
  const { plural } = ARTICLE_KIND_LABELS[kind];
  return { title: plural, description: `${plural} Use Origens, vendidas pela Uma Penca.`, alternates: { canonical: articlePagePath(region, kind) } };
}

/**
 * The page of ONE kind of Uma Penca article: `/<region>/canecas`, `/<region>/ecobags` (the "Artigos" menu leads here, one entry per kind). It shows the
 * articles of that kind whose title names one of the region's places ("Caneca Lá de Palmas | TO" only in the Norte), plus the generic ones that name none
 * (region.ts); each opens its Uma Penca product page. With none, the page is a 404, so no link ever lands on an empty shelf. A kind with more than a page of
 * articles gets the city filter (ArticleShelf); the city of each one is read from its title (`articleCity`). The articles are a separate purchase from the
 * shirts (another store, cart, shipping and payment): the header says so before anything else. No "Crie a sua" card here: the page is the products.
 */
export async function ArticleKindPage({ region, kind }: { region: string; kind: ArticleKind }) {
  if (!isRegionSlug(region) || !isRegionLaunched(region)) notFound();
  const articles = (readUmaPencaSnapshot()?.articles ?? []).filter((a) => a.kind === kind && isArticleOfRegion(a, region));
  if (articles.length === 0) notFound();
  // The store-wide buy button (Aparência, global): on the articles' cards too. Without one, still "Comprar": the card leaves the store for
  // Uma Penca, and a bare photo and price left people unsure the card was where to buy.
  const buy = storeCardButton() ?? { label: "Comprar", style: "button" as const };
  const hover = umaPencaHoverPhotos();
  const labels = ARTICLE_KIND_LABELS[kind];
  const kinds = articleNavItems(region);

  return (
    <div className="wrap py-10 lg:py-16">
      <header className="max-w-[60ch]">
        <h1 className="t-h1">{labels.plural}</h1>
        <p className="t-body mt-3">{labels.plural} com as nossas estampas.</p>
        <aside aria-label="Compra separada das camisetas" className="mt-5 border-l-4 border-region-accent bg-paper px-4 py-3" data-testid="separate-purchase-notice">
          <p className="t-small font-bold">Compra separada das camisetas</p>
          <p className="t-small mt-1 text-ink-soft">
            {labels.plural} são vendidas e entregues pela Uma Penca, nossa parceira. Carrinho, frete e pagamento são separados da loja de camisetas: se quiser os
            dois, faça um pedido em cada loja.
          </p>
        </aside>
        {kinds.length > 1 && (
          <nav aria-label="Tipos de artigo" className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
            {kinds.map((item) => (
              <Link key={item.href} href={item.href} aria-current={item.href === articlePagePath(region, kind) ? "page" : undefined} className="link-line t-small font-semibold aria-[current=page]:font-extrabold">
                {item.label}
              </Link>
            ))}
          </nav>
        )}
      </header>

      <div className="mt-10 lg:mt-14">
        <ArticleShelf
          items={articles.map((article) => {
            const city = articleCity(article.title);
            // Only what a card needs travels to the browser: the shelf has a thousand of them.
            return { article: { ...article, description: "", additionalImageUrls: [] }, city: city?.name ?? null, uf: article.uf ?? city?.uf ?? null, ...(hover[article.id] ? { hover: hover[article.id] } : {}) };
          })}
          labels={labels}
          ufs={REGIONS[region].ufs}
          region={region}
          sizes={SIZES}
          buy={buy}
          priority
        />
      </div>
    </div>
  );
}
