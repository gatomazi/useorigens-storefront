"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { SOURCES } from "@/lib/analytics/sources";
import { trackGoToInk } from "@/lib/analytics/track";
import type { MegaCategory, MegaLink, MegaMenuData, MegaPlace, MegaProduct, MegaThumb } from "@/lib/catalog/mega-menu";
import type { RegionSlug } from "@/lib/geo/regions";
import { TrackedStateLink } from "../analytics/TrackedStateLink";
import { CityJourneyTrigger } from "../city-journey/CityJourney";
import { HeaderDropdown } from "./HeaderDropdown";

/**
 * The desktop "Produtos" menu: the categories of the store on the left, and on the right what is inside the one the pointer (or the keyboard) is on:
 * the region's states and some of their cities for "Seu Lugar", the subcategories for the others. Each category is a real link to its page; hovering or
 * focusing it only changes the right side, so nothing is lost without a mouse. The data is built on the server (catalog/mega-menu.ts); closing on a
 * click outside, Escape and navigation is the same wrapper the other header menus use.
 *
 * Height: on a tall screen (a 1080p monitor) it is drawn roomy. On a short one (`short:`, globals.css: a laptop) the same menu trades height for width:
 * wider, a narrower list, cities and collections in more columns, a smaller strip of pictures. It never grows past the screen: the box scrolls inside.
 */
export function MegaMenu({ menu, region }: { menu: MegaMenuData; region: RegionSlug }) {
  const [activeId, setActiveId] = useState(menu.categories[0].id);
  const active = menu.categories.find((c) => c.id === activeId) ?? menu.categories[0];

  return (
    <HeaderDropdown>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 whitespace-nowrap py-1 text-[0.9375rem] font-semibold [&::-webkit-details-marker]:hidden" data-testid="header-mega">
        {menu.label}
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      {/* Hung from the header's bottom edge (the header is the nearest positioned box), as wide as the page's column, whatever the trigger's position. */}
      <div className="absolute left-1/2 top-full z-50 max-h-[calc(100dvh-7.25rem)] w-[min(70rem,calc(100vw-2rem))] -translate-x-1/2 overflow-y-auto border-2 border-ink bg-white text-ink short:w-[min(80rem,calc(100vw-2rem))]" data-testid="header-mega-panel">
        <div className="grid grid-cols-[18rem_minmax(0,1fr)] short:grid-cols-[15rem_minmax(0,1fr)]">
          <ul className="border-r border-line py-1">
            {menu.categories.map((category) => (
              <li key={category.id}>
                <RailItem category={category} on={category.id === active.id} onActivate={() => setActiveId(category.id)} />
              </li>
            ))}
          </ul>
          {/* Every category's panel sits in the same cell and only the active one is visible: the box is always as tall as the tallest, so the menu never
              jumps while the pointer moves down the list, and a hidden panel is out of the tab order. */}
          <div className="grid p-6 short:p-4">
            {menu.categories.map((category) => {
              const shown = category.id === active.id;
              return (
                <div key={category.id} className={`col-start-1 row-start-1 ${shown ? "" : "invisible"}`} aria-hidden={shown ? undefined : true}>
                  <Heading category={category} />
                  {category.kind === "places" ? <Places places={category.places} region={region} /> : <Subcategories category={category} shown={shown} />}
                </div>
              );
            })}
          </div>
        </div>
        {/* Only the active category's pictures are drawn, so opening the menu loads one strip, not five. */}
        <Thumbs key={active.id} items={active.thumbs} />
        {menu.strip.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-7 gap-y-1 border-t border-line bg-paper px-6 py-1.5">
            {menu.strip.map((link) => (
              <Link key={link.href} href={link.href} className="link-line inline-flex min-h-11 items-center text-[0.9375rem] font-semibold short:min-h-9">
                {link.label}
              </Link>
            ))}
          </div>
        )}
      </div>
    </HeaderDropdown>
  );
}

function RailItem({ category, on, onActivate }: { category: MegaCategory; on: boolean; onActivate: () => void }) {
  const className = `group/item flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left short:min-h-12 short:py-1.5 ${on ? "bg-ink text-white" : "hover:bg-paper"}`;
  const body = (
    <>
      <span className="min-w-0">
        <span className="block text-[0.9375rem] font-semibold leading-tight">{category.label}</span>
        {category.detail && <span className={`mt-0.5 block text-[0.8125rem] leading-tight ${on ? "text-white/80" : "text-ink-mute"}`}>{category.detail}</span>}
      </span>
      <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-4 w-4 shrink-0 ${on ? "opacity-100" : "opacity-0"}`} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="m9 6 6 6-6 6" />
      </svg>
    </>
  );
  // The group of collections that belong to no category has no page: it is a button, the others are the categories' own pages.
  return category.href ? (
    <Link href={category.href} className={className} onMouseEnter={onActivate} onFocus={onActivate} aria-current={on ? "true" : undefined}>
      {body}
    </Link>
  ) : (
    <button type="button" className={className} onMouseEnter={onActivate} onFocus={onActivate} onClick={onActivate} aria-pressed={on}>
      {body}
    </button>
  );
}

function Heading({ category }: { category: MegaCategory }) {
  return (
    <div className="flex items-end justify-between gap-6 border-b border-line pb-3 short:pb-2">
      <div className="min-w-0">
        <p className="font-display text-[1.75rem] font-extrabold uppercase leading-none short:text-[1.375rem]">{category.label}</p>
        {category.detail && <p className="mt-1.5 text-[0.9375rem] text-ink-soft short:hidden">{category.detail}</p>}
      </div>
      {category.href && (
        <Link href={category.href} className="link-line shrink-0 whitespace-nowrap text-[0.9375rem] font-semibold">
          Ver tudo
        </Link>
      )}
    </div>
  );
}

function Places({ places, region }: { places: MegaPlace[]; region: RegionSlug }) {
  return (
    <>
      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(11.5rem,1fr))] gap-x-8 gap-y-6 short:mt-3 short:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] short:gap-y-3">
        {places.map((place) => (
          <section key={place.uf} aria-label={place.label}>
            {place.trackState ? (
              <TrackedStateLink href={place.href} params={{ state: place.trackState.state, region, source: SOURCES.stateSelector }} className="group/state flex items-center gap-3">
                <StateHead place={place} />
              </TrackedStateLink>
            ) : (
              <Link href={place.href} className="group/state flex items-center gap-3">
                <StateHead place={place} />
              </Link>
            )}
            {place.cities.length > 0 && (
              <ul className="mt-2 short:mt-1 short:grid short:grid-cols-2 short:gap-x-3">
                {place.cities.map((city) => (
                  <li key={city.href} className="min-w-0">
                    <Link href={city.href} title={city.label} className="flex min-h-9 items-center truncate text-[0.9375rem] hover:underline short:min-h-8">
                      {city.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link href={place.href} className="link-line mt-1 inline-flex min-h-9 items-center text-[0.875rem] font-semibold short:min-h-8">
              Todas de {place.label}
            </Link>
          </section>
        ))}
      </div>
      <div className="mt-6 border-t border-line pt-3 short:mt-3 short:pt-1">
        <CityJourneyTrigger variant="link" label="Não achou? Busque a sua cidade" />
      </div>
    </>
  );
}

function StateHead({ place }: { place: MegaPlace }) {
  return (
    <>
      <span aria-hidden="true" className="font-display text-[1.75rem] font-extrabold uppercase leading-none text-region-primary short:text-[1.375rem]">{place.uf}</span>
      <span className="min-w-0">
        <span className="block text-[0.9375rem] font-semibold leading-tight group-hover/state:underline">{place.label}</span>
        {place.detail && <span className="mt-0.5 block text-[0.8125rem] leading-tight text-ink-mute">{place.detail}</span>}
      </span>
    </>
  );
}

function Subcategories({ category, shown }: { category: Extract<MegaCategory, { kind: "collection" }>; shown: boolean }) {
  const subs: MegaLink[] = category.subcategories;
  // Nothing inside: the category's best sellers, as small cards with their price (the panel is not left with one lonely "Ver tudo").
  if (subs.length === 0 && category.best.length > 0) return <BestSellers products={category.best} ranked={category.bestRanked} shown={shown} />;
  if (subs.length === 0) {
    return (
      <p className="mt-5 max-w-md text-[0.9375rem] text-ink-soft short:mt-3">
        {category.href ? (
          <>
            Todas as estampas de {category.label} numa página só.{" "}
            <Link href={category.href} className="link-line font-semibold text-ink">
              Ver tudo
            </Link>
          </>
        ) : (
          "Nada por aqui ainda."
        )}
      </p>
    );
  }
  return (
    <ul className="mt-5 grid grid-cols-2 gap-3 short:mt-3 short:grid-cols-3">
      {subs.map((sub) => (
        <li key={sub.href}>
          <Link href={sub.href} className="group/sub flex h-full min-h-16 flex-col justify-center border border-line px-4 py-3 hover:border-ink hover:bg-ink hover:text-white short:min-h-12 short:py-2">
            <span className="text-[0.9375rem] font-semibold leading-tight">{sub.label}</span>
            {sub.detail && <span className="mt-0.5 text-[0.8125rem] leading-snug text-ink-mute group-hover/sub:text-white/80">{sub.detail}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * A category with no collection inside shows its best sellers as small cards (photo, name, price; the old price struck out while on sale), two across and
 * three down; the compact menu keeps the first four. Each opens its INK product page, reported like any other INK product link (GoToInk).
 */
function BestSellers({ products, ranked, shown }: { products: MegaProduct[]; ranked: boolean; /** Only the open category draws its photos: every panel is in the page (so the menu keeps one height), a hidden one downloads nothing. */ shown: boolean }) {
  return (
    <section aria-label={ranked ? "Mais vendidos" : "Em destaque"} className="mt-4 short:mt-3" data-testid="mega-best-sellers">
      <p className="t-label mb-2 text-ink-mute" aria-hidden="true">{ranked ? "Mais vendidos" : "Em destaque"}</p>
      <ul className="grid grid-cols-2 gap-3">
        {products.map((p, i) => (
          <li key={p.id} className={i >= 4 ? "short:hidden" : ""}>
            <a
              href={p.href}
              onClick={() => trackGoToInk({ productId: p.id, sourceSection: SOURCES.menuBestSellers, productName: p.name, destinationUrl: p.href })}
              className="group flex h-full items-center gap-3 border border-line p-2 hover:border-ink"
            >
              <span className="relative block h-20 w-20 shrink-0 overflow-hidden bg-ground short:h-14 short:w-14" aria-hidden="true">
                {shown && <Image src={p.imageUrl} alt="" fill sizes="80px" quality={70} loading="lazy" className="object-contain" />}
              </span>
              <span className="min-w-0">
                <span className="line-clamp-2 block text-[0.9375rem] font-semibold leading-tight group-hover:underline">{p.name}</span>
                {p.price && (
                  <span className="mt-1 block text-[0.9375rem] font-semibold">
                    {p.price}
                    {p.listPrice && <span className="ml-2 text-[0.8125rem] font-normal text-ink-mute line-through">{p.listPrice}</span>}
                  </span>
                )}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** On a short screen a picture is 56 px wide (80 on a tall one) with a 12 px gap; one half of the turning strip must still cover the widest menu. */
const SMALLEST_STEP = 68;
const COVER_PX = 1300;
const TALL_STEP = 92;
const TURN_PX_PER_SECOND = 28;

/**
 * The strip of small pictures under the open menu: the active category's products, turning slowly from right to left. It stops under the pointer and
 * under the keyboard focus, and for people who asked for less motion it is a still row they scroll (the repeated parts are hidden). With very few
 * pictures it does not turn at all; with fewer than fill the width they are repeated, so the loop never shows a gap. The row keeps its height when a
 * category has no pictures, so the menu never jumps.
 */
function Thumbs({ items }: { items: MegaThumb[] }) {
  const turns = items.length >= 10;
  const times = turns ? Math.max(1, Math.ceil(COVER_PX / (items.length * SMALLEST_STEP))) : 1;
  const half = Array.from({ length: times }, (_, k) => items.map((thumb) => ({ thumb, copy: k > 0 }))).flat();
  const seconds = Math.round((half.length * TALL_STEP) / TURN_PX_PER_SECOND);
  const row = (repeat: boolean) => (
    <ul className="flex shrink-0 gap-3 pr-3" aria-hidden={repeat ? true : undefined}>
      {half.map(({ thumb, copy }, i) => {
        const hidden = repeat || copy;
        return (
          <li key={`${thumb.href}-${i}`} className={`shrink-0 ${copy ? "mega-thumbs-copy" : ""}`} aria-hidden={copy && !repeat ? true : undefined}>
            <Link href={thumb.href} tabIndex={hidden ? -1 : undefined} title={thumb.name} className="block h-20 w-20 overflow-hidden bg-ground outline-offset-2 hover:outline hover:outline-2 hover:outline-ink short:h-14 short:w-14">
              <Image src={thumb.imageUrl} alt={hidden ? "" : thumb.name} width={80} height={80} sizes="80px" loading="lazy" className="h-full w-full object-contain text-[0.6875rem] leading-tight" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="mega-thumbs min-h-[7.25rem] overflow-hidden border-t border-line px-6 py-3 short:min-h-[5rem] short:py-2" data-testid="header-mega-thumbs">
      {items.length > 0 && (
        <div className={turns ? "mega-thumbs-track flex w-max" : "flex"} style={turns ? ({ "--mega-turn": `${seconds}s` } as React.CSSProperties) : undefined}>
          {row(false)}
          {turns && row(true)}
        </div>
      )}
    </div>
  );
}
