import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RegionalPhotoSection } from "@/components/banners/RegionalPhotoSection";
import { FamilyGrid } from "@/components/catalog/FamilyGrid";
import { ProductCarousel } from "@/components/catalog/ProductCarousel";
import { Campaign } from "@/components/home/Campaign";
import { RegionHero } from "@/components/home/RegionHero";
import { HomeSections } from "@/components/home/HomeSections";
import { StateCards } from "@/components/home/StateCards";
import { MundoBlocoHome } from "@/components/mundo/entrada/MundoEntradas";
import { mundoEntradasAtivas } from "@/lib/mundo/flag";
import { PodioTeaser } from "@/components/podio/PodioTeaser";
import { ReviewsSection } from "@/components/reviews/ReviewsSection";
import { getPodiumLeaders } from "@/lib/podio/server";
import { homeReviews } from "@/lib/reviews/source";
import { SOURCES } from "@/lib/analytics/sources";
import { CityJourneyTrigger } from "@/components/city-journey/CityJourney";
import { bannerFor, usableBannerAsset } from "@/lib/editorial/banners";
import { REAL_COLLECTIONS } from "@/lib/editorial/collections";
import { getRegionHome } from "@/lib/home";
import { REGIONS, isRegionSlug, type RegionSlug } from "@/lib/geo/regions";
import { isRegionLaunched } from "@/lib/regions/launched";
import { categoryProps } from "@/lib/catalog/collection-source";
import { getCatalog } from "@/lib/catalog/repository";
import { homeBundle, siteConfigHomeEnabled } from "@/lib/site-config/flag";
import { JsonLd } from "@/components/seo/JsonLd";
import { regionDescription, regionTitle } from "@/lib/seo/copy";
import { organization, webSite } from "@/lib/seo/jsonld";
import { pageOpenGraph } from "@/lib/seo/open-graph";
import { INSTAGRAM_URLS, SITE_URL } from "@/lib/site";

// One minute (it was an hour): the Black Month calendar opens and closes its weeks at Brasília midnight (src/lib/site-config/checkpoints.ts), and
// an ended offer must not keep showing as active. Regenerating a page at most once a minute is cheap.
export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ region: string }> }): Promise<Metadata> {
  const { region } = await params;
  if (!isRegionSlug(region) || !isRegionLaunched(region)) return {};
  const title = regionTitle(region);
  const description = regionDescription(region);
  return {
    title,
    description,
    alternates: { canonical: `/${region}` },
    openGraph: pageOpenGraph({ title: `Use Origens ${REGIONS[region].name}`, description, path: `/${region}`, imageUrl: getRegionHome(region).heroFamilies[0]?.imageUrl }),
  };
}

/** Site + organisation structured data: only facts that are verifiable (the name, the domain, the region's logo, its own Instagram and the name the region was known by). */
function RegionStructuredData({ region }: { region: RegionSlug }) {
  const logo = region === "centro-oeste" ? "centro" : region;
  const { brand } = REGIONS[region];
  return (
    <>
      <JsonLd data={webSite(SITE_URL, brand)} />
      <JsonLd data={organization(SITE_URL, { logoPath: `/brand/logo-${logo}.png`, sameAs: [INSTAGRAM_URLS[region]], alternateName: brand })} />
    </>
  );
}

/**
 * Home section order (CLAUDE_HOME_LENDA_ORDER_VIEW_ALL.md — do not reorganize without another review):
 * Hero → Estilos → Da Nossa Terra → Estados → Redesenhos → Feito Para Você → Fala daqui → DDD → Avaliações → Campanha.
 * "Avaliações" (Sul only, src/lib/reviews) was ADDED before the closing campaign; nothing above it moved.
 * "Cidades para começar" stays removed: search already resolves city discovery.
 */
export default async function RegionHome({ params }: { params: Promise<{ region: string }> }) {
  const { region } = await params;
  if (!isRegionSlug(region) || !isRegionLaunched(region)) notFound();

  const home = getRegionHome(region);

  // The store's real reviews, read from INK's public page through Next's data cache; null (nothing shown) when off, unreadable or too thin.
  // Both homes below draw them (the config-driven one is what runs when SITE_CONFIG_HOME=on, which is how production is set).
  const reviews = await homeReviews(region);

  // Config-driven home (CMS foundation). OFF unless SITE_CONFIG_HOME=on; the hard-coded home further down is what is served when it is off.
  if (siteConfigHomeEnabled()) {
    // Collections come from the local collections snapshot only when a section asks for one (none does in the seed) — never from INK.
    const bundle = homeBundle();
    const catalog = getCatalog();
    return (
      <>
        <RegionStructuredData region={region} />
        <HomeSections region={region} home={home} bundle={bundle} reviews={reviews} {...categoryProps((store) => catalog.productsOfStore(store), bundle.docs[region])} />
      </>
    );
  }

  const { showcase } = home;
  const cityPath = showcase ? `/${region}/${showcase.city.uf.toLowerCase()}/${showcase.city.slug}` : null;
  const falaPhoto = usableBannerAsset("collection", bannerFor(region, "collection", "fala-daqui"));

  return (
    <>
      <RegionStructuredData region={region} />
      <RegionHero region={region} cityCount={home.cityCount} trio={home.heroFamilies} config={bannerFor(region, "hero")} />

      {/* The product idea, shown on one real city. Only styles that exist for it. */}
      {showcase && cityPath && (
        <section id="estilos" aria-labelledby="styles-title" className="wrap py-14 lg:py-24">
          <div className="mb-8 max-w-2xl lg:mb-12">
            <h2 id="styles-title" className="t-h2">
              Sua cidade, de 8 jeitos.
            </h2>
            <p className="t-body mt-3 text-ink-soft">
              Do mapa às coordenadas: escolha a estampa que mais combina com o seu lugar. O exemplo aqui é {showcase.city.name} —
              ao abrir a sua, você vê só os estilos que existem para ela.
            </p>
            <div className="mt-3">
              <CityJourneyTrigger variant="link" />
            </div>
          </div>
          <FamilyGrid entries={showcase.families} hrefBase={cityPath} cityName={showcase.city.name} stateUf={showcase.city.uf} sourceSection={SOURCES.homeStyles} directToInk />
        </section>
      )}

      {/* Regionalism direct, not tied to one city: the state's own line + demonym products, balanced RS/SC/PR. */}
      {home.terra.length > 0 && (
        <section id="terra" className="paper">
          <div className="wrap py-14 lg:py-24">
            <ProductCarousel
              items={home.terra}
              labelledBy="terra-title"
              title="Da Nossa Terra"
              intro="O estado inteiro numa camiseta, não só uma cidade."
              viewAllHref={REAL_COLLECTIONS.terra}
              sourceSection={SOURCES.homeTerra}
            />
          </div>
        </section>
      )}

      <StateCards region={region} states={home.states} />
      {mundoEntradasAtivas() && <MundoBlocoHome region={region} />}
      {/* "Quem está no pódio?": right after the state chooser; the leader of each state, linking to its full podium (docs/storefront/podio.md). */}
      <PodioTeaser region={region} leaders={getPodiumLeaders(region, home.states.map((s) => s.uf))} />

      {/*
        Editorial complementar: a parallel trail, never mixed with the city families nor with Da Nossa
        Terra above. Bigger, more editorial cards (poster frame); real INK products, curated in editorial/recreations.ts.
        "Ver todos" points to the real store collection "Do Nosso Jeito", verified to hold this same line
        (editorial/collections.ts) — the closest real match; the home's own name stays "Redesenhos do Sul".
      */}
      {home.recreations.length > 0 && (
        <section id="redesenhos" className="paper">
          <div className="wrap py-14 lg:py-24">
            <ProductCarousel
              poster
              items={home.recreations}
              labelledBy="redesenhos-title"
              title="Redesenhos do Sul"
              intro="Obras, referências e ícones reinterpretados com sotaque local."
              viewAllHref={REAL_COLLECTIONS.redesenhos}
              sourceSection={SOURCES.homeRedesenhos}
            />
          </div>
        </section>
      )}

      {/* The real "Lenda" line — who wears it (Pai/Mãe/Marido/Esposa), never a city/map personalization. */}
      {home.feitoParaVoce.length > 0 && (
        <section id="feito-para-voce" className="wrap py-14 lg:py-24">
          <ProductCarousel
            items={home.feitoParaVoce}
            labelledBy="feito-para-voce-title"
            title="Feito Para Você"
            intro="Escolha a combinação que mais parece com quem vai vestir."
            viewAllHref={REAL_COLLECTIONS.feitoParaVoce}
            sourceSection={SOURCES.homeFeitoParaVoce}
          />
        </section>
      )}

      {home.fala.length > 0 && (
        // The one strong regional block of the home: the region's own photo, tinted with its primary colour
        // (regional-wash-primary), white text. The banner is this section's background, never a slice before it.
        <section id="fala" className="relative isolate overflow-hidden bg-region-primary text-white">
          {falaPhoto && <RegionalPhotoSection asset={falaPhoto} wash="regional-wash-primary" baseClassName="bg-region-primary" />}
          <div className="wrap py-14 lg:py-24">
            <ProductCarousel
              tone="dark"
              items={home.fala}
              labelledBy="fala-title"
              title="Fala daqui"
              intro="Expressões dos três estados, sempre com o lugar de onde vêm."
              viewAllHref={REAL_COLLECTIONS.fala}
              sourceSection={SOURCES.homeFala}
            />
          </div>
        </section>
      )}

      {/*
        DDD keeps a plain ground on purpose: it is a carousel of small product photos, which need a calm, flat
        surface to read; a photo behind them would compete with the product rather than ambient it. A "ddd" banner
        is delivered and ready in banners.ts, but no page renders it right now (docs/decisions/0003).
        No "Ver todos" here: the live store has no separate DDD collection — the DDD-coded products live inside
        its "Fala Daqui" collection (verified, editorial/collections.ts), the same URL the section above already
        links to. Pointing this section at it too would just repeat that link, not add a real destination.
      */}
      {home.ddd.length > 0 && (
        <section id="geografia" className="wrap py-14 lg:py-24">
          <ProductCarousel
            items={home.ddd}
            labelledBy="ddd-title"
            title="O número de cada região"
            intro="O DDD e o nome da região, do Paraná ao Rio Grande do Sul."
            sourceSection={SOURCES.homeDdd}
          />
        </section>
      )}

      {reviews && <ReviewsSection data={reviews} />}

      <Campaign region={region} crops={home.campaignCrops} config={bannerFor(region, "campaign")} />
    </>
  );
}
