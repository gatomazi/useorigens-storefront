import Image from "next/image";
import { MundoLinkRodape } from "@/components/mundo/entrada/MundoEntradas";
import { mundoEntradasAtivas } from "@/lib/mundo/flag";
import Link from "next/link";
import { REGIONS, STATE_NAMES, type RegionSlug } from "@/lib/geo/regions";
import { launchedRegions } from "@/lib/regions/launched";
import { INSTAGRAM_URLS, LEGACY_STORE_URLS } from "@/lib/site";
import { homeBundle, siteConfigHomeEnabled } from "@/lib/site-config/flag";
import { regionChrome, regionMegaMenu } from "@/lib/site-config/chrome";
import { hasStatesSection } from "@/lib/site-config/nav";
import { coveredByProducts, headerBarItems, MEGA_ARTICLES_ID, regionPath } from "@/lib/site-config/navigation";
import { headerActionsOf, type HeaderAction, type HeaderActionStyle } from "@/lib/site-config/navigation-schema";

/** Another region: this site's own page once that region is publicly launched, otherwise the legacy INK store it has always linked to. */
const otherRegionHref = (slug: RegionSlug, launched: readonly RegionSlug[]): string => (launched.includes(slug) ? `/${slug}` : LEGACY_STORE_URLS[slug]);
import { numberPt } from "@/lib/format";
import { SOURCES } from "@/lib/analytics/sources";
import { PrivacyPreferencesLink } from "../consent/PrivacyPreferencesLink";
import { TrackedStateLink } from "../analytics/TrackedStateLink";
import { HeaderDropdown } from "./HeaderDropdown";
import { HeaderShell } from "./HeaderShell";
import { MegaMenu } from "./MegaMenu";
import { MobileMenu } from "./MobileMenu";
import { PriorityLinks } from "./PriorityLinks";
import { highlightProps } from "./menu-highlight";
import { CartMirrorMenu } from "../cart-mirror/CartMirrorMenu";
import { cartRegionFor, checkoutStoreFor, storeForRegion } from "@/lib/catalog/commerce-mode";
import { journeyPicks } from "@/lib/catalog/city-journey";
import { CityJourney, CityJourneyTrigger } from "../city-journey/CityJourney";
import { AccountMenu, accountLinks } from "./AccountMenu";
import { FavoritesMenu } from "../favorites/FavoritesMenu";
import { SearchDialog } from "../search/SearchDialog";
import { TopBarMessages } from "./TopBarMessages";
import { topBarSchedule, type TopBarConfig } from "@/lib/site-config/top-bar";
import { publishedTopBar } from "@/lib/site-config/top-bar-public";

/** The instant of this render (the strip's schedule is decided against it, then again in the browser). */
const renderTime = (): number => Date.now();

/**
 * The strip above the header: the region's "Faixa do topo" messages (CMS, published only) when one is live, otherwise the default line. `topBar`
 * overrides the published configuration (the CMS preview of a draft).
 */
export function AnnouncementBar({ region, cityCount, topBar }: { region: RegionSlug; cityCount: number; topBar?: TopBarConfig }) {
  const now = renderTime();
  const schedule = topBarSchedule(topBar ?? publishedTopBar(region), now);
  const fallback = (
    <p className="wrap py-2 text-center text-[0.8125rem] font-medium leading-snug sm:text-[0.875rem]">
      {numberPt.format(cityCount)} cidades do {REGIONS[region].name} em camiseta.<span className="hidden sm:inline"> Você escolhe aqui e finaliza a compra {checkoutStoreFor(region).finishIn}.</span>
    </p>
  );
  return (
    // Black, as always; the editorial theme paints it its green (`--strip-bg`); the strip's own colours (CMS) still win, on the messages.
    <div className="on-ink" style={{ background: "var(--strip-bg, #000)" }}>
      {schedule ? <TopBarMessages schedule={schedule} renderedAt={now}>{fallback}</TopBarMessages> : fallback}
    </div>
  );
}

/** The section links of the header, from the region's published home (see site-config/nav.ts); the original three when the config-driven home is off. */
function headerDoc(region: RegionSlug) {
  return siteConfigHomeEnabled() ? homeBundle().docs[region] : undefined;
}

/** `headerActions`: the look of the buttons on the right when drawing a DRAFT (the panel's preview); absent = the region's published menu. */
export function Header({ region, headerActions }: { region: RegionSlug; headerActions?: Record<HeaderAction, HeaderActionStyle> }) {
  // One source for mobile and desktop (site-config/navigation.ts): the region's links, its launched states and the other LAUNCHED regions, with the
  // labels / order / visibility the CMS published. Nothing here lists a state or a region by hand.
  const { navigation } = regionChrome(region);
  // The buttons on the right: icon only or icon and word, each as the region's menu says (Menu › Ícones do topo).
  const actions = headerActions ?? headerActionsOf(headerDoc(region)?.navigation);
  // The home's links first, then the collections the owner put on the bar: when the row is too short for all of them, the last ones step out (they are
  // all in "Categorias" anyway).
  const states = navigation.states;
  // The "Estados" dropdown already leads to the home's state chooser ("Ver estados"): the home's own "Estados" link would say it twice (headerBarItems).
  const items = headerBarItems(navigation);
  const categories = navigation.categories;
  const articles = navigation.articles;
  const others = navigation.regions;
  // "Estampas": one big menu (states, categories and what is inside them) in place of the two dropdowns below. Only while the owner shows "Categorias" and there is
  // something to draw; otherwise the two dropdowns are drawn as before.
  const mega = categories.length > 0 ? regionMegaMenu(region, states, { label: navigation.articlesLabel, items: articles }) : null;
  // "Artigos" is a group of that big menu: its own dropdown (or plain link) on the bar would say it twice.
  const articlesInMega = Boolean(mega?.categories.some((c) => c.id === MEGA_ARTICLES_ID));
  // On a phone "Produtos" takes over the "Comprar" block: the home's shortcuts it covers go, the rest (a page such as "Personalize", a section the owner chose) are rows of it.
  const phoneLinks = mega ? navigation.primary.filter((item) => !coveredByProducts(item.href)) : [];
  // Long lists read down the columns, never one endless column. Collections with descriptions take more room: two columns from five entries.
  const described = categories.some((c) => c.detail);
  const columns = described ? (categories.length > 4 ? 2 : 1) : categories.length > 16 ? 3 : categories.length > 8 ? 2 : 1;

  const home = `Use Origens ${REGIONS[region].name}, página inicial`;
  const logo = `/brand/logo-${region === "centro-oeste" ? "centro" : region}.png`;

  return (
    <HeaderShell>
      {/* Phones (below 640px): the menu, the search as a field in the middle (the store is a search) and the brand's tag on the right; Meus Lugares
          goes into the menu. From 640px, as before: the menu or the bar, the logo with its name on the left and the icons on the right. */}
      <div className="wrap site-header-row flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-1">
          <MobileMenu
            blocks={navigation.blocks}
            search={<CityJourneyTrigger variant="field" />}
            account={accountLinks(storeForRegion(region))}
            favorites={`/${region}/minhas-estampas`}
            mega={mega}
            shortcuts={phoneLinks}
            region={region}
          />
          <Link href={regionPath(region)} className="hidden min-h-11 items-center gap-2.5 sm:flex" aria-label={home}>
            <Image src={logo} alt="" width={40} height={40} className="h-9 w-9" priority unoptimized />
            <span translate="no" className="font-display text-[1.6rem] font-black uppercase leading-none tracking-[0.02em]">Use Origens</span>
          </Link>
        </div>

        <SearchDialog region={region} variant="bar" source={SOURCES.headerSearchBar} />

        <nav aria-label="Principal" className="hidden min-w-0 flex-1 items-center justify-center gap-6 px-4 lg:flex xl:gap-8 xl:px-8">
          {/* The first path: the visitor's own city, its designs and the piece, on one screen (a button: it opens the journey, it goes nowhere). */}
          <CityJourneyTrigger variant="nav" />
          {mega && <MegaMenu menu={mega} region={region} />}
          {!mega && states.length > 0 && (
            <HeaderDropdown className="relative">
              {/* Named after what it lists (the region's states): "Regiões" next to the "Sul ▾" region switcher read as two menus of the same thing. */}
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 whitespace-nowrap py-1 text-[0.9375rem] font-semibold [&::-webkit-details-marker]:hidden" data-testid="header-states">
                Estados
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              {/* One entry per state, every entry on the same grid (UF, name, number of places), so a long name never shifts its neighbours. */}
              <ul className="absolute left-0 top-full z-50 mt-1 w-72 border-2 border-ink bg-white py-1 text-ink">
                {states.map((s) => (
                  <li key={s.href}>
                    <TrackedStateLink href={s.href} params={{ state: s.trackState!.state, region, source: SOURCES.stateSelector }} className="group/item grid min-h-14 grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-3 px-4 py-2 hover:bg-ink hover:text-white">
                      <span aria-hidden="true" className="font-display text-[1.625rem] font-extrabold uppercase leading-none text-region-primary group-hover/item:text-white">{s.badge}</span>
                      <span className="min-w-0">
                        <span className="block text-[0.9375rem] font-semibold leading-tight">{s.label}</span>
                        {s.detail && <span className="mt-0.5 block text-[0.8125rem] leading-tight text-ink-mute group-hover/item:text-white/80">{s.detail}</span>}
                      </span>
                    </TrackedStateLink>
                  </li>
                ))}
                {hasStatesSection(headerDoc(region)) && (
                  <li className="border-t border-line">
                    <Link href={`${regionPath(region)}#estados`} className="flex min-h-11 items-center px-4 text-[0.9375rem] font-semibold hover:bg-ink hover:text-white">
                      Ver estados
                    </Link>
                  </li>
                )}
              </ul>
            </HeaderDropdown>
          )}
          {!mega && categories.length > 0 && (
            <HeaderDropdown className="relative">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 whitespace-nowrap py-1 text-[0.9375rem] font-semibold [&::-webkit-details-marker]:hidden" data-testid="header-categories">
                {navigation.categoriesLabel}
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <ul
                className={`absolute left-1/2 top-full z-50 mt-1 grid max-h-[calc(100dvh-6rem)] min-w-52 max-w-[calc(100vw-2rem)] -translate-x-1/2 grid-flow-col overflow-y-auto border-2 border-ink bg-white py-1 text-ink ${described ? "w-[min(40rem,calc(100vw-2rem))] auto-cols-fr" : "w-max"}`}
                style={{ gridTemplateRows: `repeat(${Math.ceil(categories.length / columns)}, auto)` }}
              >
                {categories.map((c) => (
                  <li key={c.href} className="min-w-0">
                    {/* With descriptions (CMS): the name and, under it, what the collection is; without, the name alone, as before. */}
                    <Link href={c.href} className={`group/item flex min-h-11 flex-col justify-center px-4 hover:bg-ink hover:text-white ${described ? "py-2" : "whitespace-nowrap"}`}>
                      <span className="text-[0.9375rem] font-semibold leading-tight">{c.label}</span>
                      {c.detail && <span className="mt-0.5 text-[0.8125rem] leading-snug text-ink-mute group-hover/item:text-white/80">{c.detail}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </HeaderDropdown>
          )}
          {/* "Artigos": a dropdown over the Uma Penca kinds the region has, one page each (Canecas, Ecobags). A region with a single kind has nothing to
              choose from: it is a plain link, as the bar's own links are. */}
          {!articlesInMega && articles.length > 1 && (
            <HeaderDropdown className="relative">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 whitespace-nowrap py-1 text-[0.9375rem] font-semibold [&::-webkit-details-marker]:hidden" data-testid="header-articles">
                {navigation.articlesLabel}
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <ul className="absolute left-0 top-full z-50 mt-1 min-w-52 border-2 border-ink bg-white py-1 text-ink">
                {articles.map((a) => (
                  <li key={a.href}>
                    <Link href={a.href} className="flex min-h-11 items-center whitespace-nowrap px-4 text-[0.9375rem] font-semibold hover:bg-ink hover:text-white">
                      {a.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </HeaderDropdown>
          )}
          {!articlesInMega && articles.length === 1 && (
            <Link href={articles[0].href} className="link-line whitespace-nowrap py-1 text-[0.9375rem] font-semibold" data-testid="header-articles">
              {articles[0].label}
            </Link>
          )}
          {items.length > 0 && (
            <PriorityLinks className="flex h-11 min-w-0 flex-wrap items-center gap-x-6 overflow-hidden xl:gap-x-8">
              {items.map((item) => (
                <li key={item.href} className="flex h-11 items-center data-[overflow]:invisible">
                  <Link href={item.href} className={`link-line whitespace-nowrap py-1 text-[0.9375rem] font-semibold ${item.highlight ? "menu-highlight" : ""}`} {...highlightProps(item.highlight)}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </PriorityLinks>
          )}
        </nav>

        <div className="flex items-center gap-1 sm:gap-3">
          {others.length > 0 && (
            <HeaderDropdown className="relative hidden lg:block">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-2 text-[0.9375rem] font-semibold [&::-webkit-details-marker]:hidden">
                {REGIONS[region].name}
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              {/* Its own white surface: reset text colour explicitly, the header above it is on a coloured background. */}
              <ul className="absolute right-0 top-full z-50 mt-1 min-w-52 border-2 border-ink bg-white py-1 text-ink">
                {others.map((r) => (
                  <li key={r.href}>
                    <Link href={r.href} className="flex min-h-11 items-center px-4 text-[0.9375rem] font-semibold hover:bg-ink hover:text-white">
                      {r.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </HeaderDropdown>
          )}
          {/* On phones, Minhas Estampas is in the menu and the search is the field in the middle. */}
          <div className="hidden sm:contents">
            <FavoritesMenu region={region} labelled={actions.favorites === "label"} />
          </div>
          <AccountMenu store={storeForRegion(region)} labelled={actions.account === "label"} />
          <CartMirrorMenu region={cartRegionFor(region)} navRegion={region} />
          <div className="hidden sm:contents">
            <SearchDialog region={region} labelled={actions.search === "label"} />
          </div>
          <Link href={regionPath(region)} className="flex min-h-11 min-w-11 shrink-0 items-center justify-end sm:hidden" aria-label={home} data-testid="header-logo-mark">
            <Image src={logo} alt="" width={40} height={40} className="h-9 w-9" priority unoptimized />
          </Link>
        </div>
      </div>
      {/* "Sua cidade": the page's one journey (the place, its designs and the piece on one screen), opened by the menu's word, the phone menu's
          box and the home's "Encontre aqui a sua cidade" (components/city-journey). Outside the row and the phone menu: only a closed dialog here. */}
      <CityJourney region={region} picks={journeyPicks(region)} finishIn={checkoutStoreFor(region).finishIn} />
    </HeaderShell>
  );
}

/** `onBrand`: the editorial home theme draws the footer on its green, with light text (`.on-brand`). */
export function Footer({ region, syncedAt, onBrand = false }: { region: RegionSlug; syncedAt: string | null; onBrand?: boolean }) {
  const r = REGIONS[region];
  const checkout = checkoutStoreFor(region);
  const others = (Object.values(REGIONS) as (typeof REGIONS)[RegionSlug][]).filter((x) => x.slug !== region);
  const launched = launchedRegions();
  const updated = syncedAt ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(new Date(syncedAt)) : null;

  return (
    <footer className={onBrand ? "on-brand" : "border-t border-line"}>
      <div className="wrap grid grid-cols-2 gap-x-6 gap-y-10 py-12 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:gap-12 md:py-14">
        <div className="col-span-2 md:col-span-1">
          <p translate="no" className="font-display text-[2rem] font-extrabold uppercase leading-none">Use Origens</p>
          <p className="t-small mt-4 max-w-xs text-ink-soft">Camisetas com o nome, o mapa e as coordenadas da sua cidade.</p>
        </div>

        <nav aria-label="Estados">
          <p className="t-label mb-3">Estados</p>
          <ul className="space-y-0">
            {r.ufs.map((uf) => (
              <li key={uf}>
                <TrackedStateLink href={`/${region}/${uf.toLowerCase()}`} params={{ state: uf, region, source: SOURCES.stateSelector }} className="link-line inline-flex min-h-11 min-w-11 items-center text-[0.9375rem]">
                  {STATE_NAMES[uf]}
                </TrackedStateLink>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Outras regiões">
          <p className="t-label mb-3">Outras regiões</p>
          <ul className="space-y-0">
            {others.map((o) => (
              <li key={o.slug}>
                <a href={otherRegionHref(o.slug, launched)} className="link-line inline-flex min-h-11 min-w-11 items-center text-[0.9375rem]">
                  {o.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Loja e redes">
          <p className="t-label mb-3">Loja</p>
          <ul className="space-y-0">
            <li>
              <a href={checkout.url} className="link-line inline-flex min-h-11 min-w-11 items-center text-[0.9375rem]">
                {checkout.linkLabel}
              </a>
            </li>
            <li>
              <a href={INSTAGRAM_URLS[region]} className="link-line inline-flex min-h-11 min-w-11 items-center text-[0.9375rem]" rel="noopener">
                Instagram
              </a>
            </li>
            <li>
              <Link href={`/${region}/seja-parceiro`} className="link-line inline-flex min-h-11 min-w-11 items-center text-[0.9375rem]">
                Seja parceiro
              </Link>
            </li>
            <li>
              <Link href={`/${region}/privacidade`} className="link-line inline-flex min-h-11 min-w-11 items-center text-[0.9375rem]">
                Política de privacidade
              </Link>
            </li>
            {mundoEntradasAtivas() && (
              <li>
                <MundoLinkRodape region={region} />
              </li>
            )}
            <li>
              <PrivacyPreferencesLink />
            </li>
          </ul>
        </nav>
      </div>

      <div className="wrap border-t border-line py-6">
        <p className="t-small max-w-xl text-ink-soft">A experiência regional da {r.brand}, agora dentro da Use Origens.</p>
        <p className="t-caption mt-3 max-w-3xl">
          Você escolhe a cidade e o estilo aqui e finaliza a compra {checkout.finishIn}, onde ficam tamanho, cor, frete e pagamento.
          {updated ? ` Preços e disponibilidade atualizados em ${updated}.` : ""}
        </p>
      </div>
    </footer>
  );
}
