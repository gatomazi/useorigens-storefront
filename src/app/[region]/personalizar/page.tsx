import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicPage } from "@/components/pages/PublicPage";
import { CreateYourOwnCard } from "@/components/umapenca/CreateYourOwnCard";
import { HUB_PAGE_SLUG, personalizationCards, personalizationHubHref } from "@/lib/customization/hub";
import { inkCatalog } from "@/lib/customization/ink-personalizables";
import { isRegionSlug, REGIONS } from "@/lib/geo/regions";
import { pageMetadata, publishedFor } from "@/lib/pages/public";
import { livePage } from "@/lib/site-config/pages";
import { hasImage, resolveBackground } from "@/lib/site-config/resolve";
import { isRegionLaunched } from "@/lib/regions/launched";

// Short, like the home's: the products of INK's category arrive AFTER the render that asks for them (a background refresh, see
// src/lib/customization/ink-personalizables.ts), so a page kept for an hour would show the empty shelf for an hour (and again after each publish).
export const revalidate = 60;

type Props = { params: Promise<{ region: string }> };

const SIZES = "(min-width: 1024px) 25vw, 50vw";

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { region } = await params;
  if (!isRegionSlug(region)) return {};
  const found = publishedFor(region);
  const page = found ? livePage(found.bundle.docs[region], "hotpage", HUB_PAGE_SLUG) : undefined;
  if (found && page) {
    const meta = pageMetadata(region, page, found.bundle);
    return { ...meta, alternates: { canonical: personalizationHubHref(region) }, openGraph: { ...meta.openGraph, url: personalizationHubHref(region) } };
  }
  return {
    title: `Estampas personalizáveis · Use Origens ${REGIONS[region].name}`,
    description: "Coloque o sobrenome da família, a sua cidade ou a sua placa numa estampa Use Origens e veja na camiseta antes de pedir.",
    alternates: { canonical: personalizationHubHref(region) },
    robots: { index: false, follow: true }, // like the models it lists (src/app/sitemap.ts leaves /personalizar out)
  };
}

/**
 * Every personalized print of the region in one place (the surname, the plate…), each card leading to its own page. When the owner composed the
 * page in the CMS (`HUB_PAGE_SLUG`), its sections are shown (the live banner, the models' cards…); otherwise the plain list of the published models
 * (src/lib/customization/hub.ts). With neither, the page is a 404, so a menu link never lands on an empty shelf.
 */
export default async function PersonalizationHubPage({ params }: Props) {
  const { region } = await params;
  if (!isRegionSlug(region) || !isRegionLaunched(region)) notFound();
  const published = publishedFor(region);
  const page = published ? livePage(published.bundle.docs[region], "hotpage", HUB_PAGE_SLUG) : undefined;
  if (published && page) {
    // The short header of the site's listing pages, unless the owner dressed the page hero with a picture of its own.
    const hero = page.sections.find((s) => s.active && s.template === "page-hero");
    const compact = !hero || !hasImage(resolveBackground(hero.appearance, published.bundle.media));
    return <PublicPage region={region} bundle={published.bundle} page={page} compactHero={compact} />;
  }
  const cards = published ? personalizationCards(published.bundle.docs[region], published.bundle.media, region, new Date(), inkCatalog(Object.values(published.bundle.docs))) : [];
  if (cards.length === 0) notFound();

  return (
    <div className="wrap py-10 lg:py-16">
      <header>
        <h1 className="t-h1">Personalize a sua</h1>
        <p className="t-body mt-3 max-w-[60ch]">
          Escolha a estampa e coloque o que é seu: o sobrenome da família, a sua cidade, a sua placa. Você vê na camiseta antes de pedir.
        </p>
      </header>
      <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:mt-14 lg:grid-cols-4">
        {cards.map((card, i) => (
          <li key={card.id}>
            <CreateYourOwnCard card={card} sizes={SIZES} priority={i < 2} />
          </li>
        ))}
      </ul>
    </div>
  );
}
