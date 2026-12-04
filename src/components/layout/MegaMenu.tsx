"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { SOURCES } from "@/lib/analytics/sources";
import type { MegaCategory, MegaMenuData, MegaPlace, MegaThumb } from "@/lib/catalog/mega-menu";
import type { RegionSlug } from "@/lib/geo/regions";
import { TrackedStateLink } from "../analytics/TrackedStateLink";
import { CityJourneyTrigger } from "../city-journey/CityJourney";
import { HeaderDropdown } from "./HeaderDropdown";

/**
 * The desktop "Produtos" menu, as wide as the page and as short as it can be: the categories are a row of tabs across the top, and under the one the
 * pointer (or the keyboard) is on, what is inside it: the region's states with some of their cities for "Seu Lugar", the collections for the others. Under
 * that, a strip of small pictures of the category and the line of occasions. Each tab is a real link to its page; hovering or focusing it only changes
 * what is below, so nothing is lost without a mouse. The data is built on the server (catalog/mega-menu.ts); closing on a click outside, Escape and
 * navigation is the same wrapper the other header menus use.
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
      {/* Hung from the header's bottom edge (the header is the nearest positioned box) across the whole screen; what is inside follows the page's column. */}
      <div className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-6rem)] overflow-y-auto border-b-2 border-ink bg-white text-ink" data-testid="header-mega-panel">
        <div className="wrap">
          <ul className="grid border-b border-line" style={{ gridTemplateColumns: `repeat(${menu.categories.length}, minmax(0, 1fr))` }}>
            {menu.categories.map((category) => (
              <li key={category.id} className="[&:not(:first-child)]:border-l [&:not(:first-child)]:border-line">
                <Tab category={category} on={category.id === active.id} onActivate={() => setActiveId(category.id)} />
              </li>
            ))}
          </ul>
          {/* Every category's panel sits in the same cell and only the active one is visible: the menu is always as tall as the tallest, so it never jumps
              while the pointer moves along the tabs, and a hidden panel is out of the tab order. */}
          <div className="grid py-3">
            {menu.categories.map((category) => {
              const shown = category.id === active.id;
              return (
                <div key={category.id} className={`col-start-1 row-start-1 ${shown ? "" : "invisible"}`} aria-hidden={shown ? undefined : true}>
                  {category.kind === "places" ? <Places category={category} region={region} /> : <Collections category={category} />}
                </div>
              );
            })}
          </div>
        </div>
        {/* Only the active category's pictures are drawn, so opening the menu loads one strip, not five. */}
        <div className="border-t border-line">
          <div className="wrap">
            <Thumbs key={active.id} items={active.thumbs} />
          </div>
        </div>
        {menu.strip.length > 0 && (
          <div className="border-t border-line bg-paper">
            <div className="wrap flex flex-wrap items-center gap-x-7">
              {menu.strip.map((link) => (
                <Link key={link.href} href={link.href} className="link-line inline-flex min-h-10 items-center text-[0.9375rem] font-semibold">
                  {link.label}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </HeaderDropdown>
  );
}

function Tab({ category, on, onActivate }: { category: MegaCategory; on: boolean; onActivate: () => void }) {
  const className = `flex h-full min-h-14 w-full flex-col justify-center px-4 py-2 text-left ${on ? "bg-ink text-white" : "hover:bg-paper"}`;
  const body = (
    <>
      <span className="block text-[0.9375rem] font-semibold leading-tight">{category.label}</span>
      {category.detail && <span className={`mt-0.5 block text-[0.8125rem] leading-tight ${on ? "text-white/80" : "text-ink-mute"}`}>{category.detail}</span>}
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

const Arrow = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h14m-6-6 6 6-6 6" />
  </svg>
);

function Places({ category, region }: { category: Extract<MegaCategory, { kind: "places" }>; region: RegionSlug }) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6">
        <CityJourneyTrigger variant="link" label="Não achou? Busque a sua cidade" />
        {category.href && (
          <Link href={category.href} className="link-line inline-flex min-h-11 items-center gap-1.5 text-[0.9375rem] font-semibold">
            Ver tudo de {category.label}
          </Link>
        )}
      </div>
      <div className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(19rem,1fr))] gap-x-10 gap-y-4">
        {category.places.map((place) => (
          <section key={place.uf} aria-label={place.label}>
            {place.trackState ? (
              <TrackedStateLink href={place.href} params={{ state: place.trackState.state, region, source: SOURCES.stateSelector }} className="group/state flex items-baseline gap-2.5">
                <StateHead place={place} />
              </TrackedStateLink>
            ) : (
              <Link href={place.href} className="group/state flex items-baseline gap-2.5">
                <StateHead place={place} />
              </Link>
            )}
            <ul className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(8.25rem,1fr))] gap-x-2">
              {place.cities.map((city) => (
                <li key={city.href}>
                  <Link href={city.href} title={city.label} className="flex min-h-9 items-center truncate whitespace-nowrap text-[0.875rem] hover:underline">
                    {city.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href={place.href} aria-label={`Ver todas as cidades de ${place.label}`} className="link-line inline-flex min-h-9 items-center gap-1.5 text-[0.875rem] font-semibold">
                  Ver todas <Arrow />
                </Link>
              </li>
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function StateHead({ place }: { place: MegaPlace }) {
  return (
    <>
      <span aria-hidden="true" className="font-display text-[1.5rem] font-extrabold uppercase leading-none text-region-primary">{place.uf}</span>
      <span className="text-[0.9375rem] font-semibold leading-tight group-hover/state:underline">{place.label}</span>
      {place.detail && <span className="text-[0.8125rem] leading-tight text-ink-mute">{place.detail}</span>}
    </>
  );
}

function Collections({ category }: { category: Extract<MegaCategory, { kind: "collection" }> }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
      {category.subcategories.map((sub) => (
        <li key={sub.href}>
          <Link href={sub.href} className="group/sub flex h-full min-h-14 flex-col justify-center border border-line px-4 py-2 hover:border-ink hover:bg-ink hover:text-white">
            <span className="text-[0.9375rem] font-semibold leading-tight">{sub.label}</span>
            {sub.detail && <span className="mt-0.5 text-[0.8125rem] leading-snug text-ink-mute group-hover/sub:text-white/80">{sub.detail}</span>}
          </Link>
        </li>
      ))}
      {category.href && (
        <li>
          <Link href={category.href} className="flex h-full min-h-14 items-center justify-between gap-2 border-2 border-ink px-4 py-2 text-[0.9375rem] font-semibold hover:bg-ink hover:text-white">
            Ver tudo de {category.label} <Arrow />
          </Link>
        </li>
      )}
    </ul>
  );
}

/** One picture is 72 px wide with a 12 px gap; the strip turns at a walking pace and one half of it must cover the page's column. */
const THUMB_STEP = 84;
const COVER_PX = 1400;
const TURN_PX_PER_SECOND = 28;

/**
 * The strip of small pictures under the open menu: the active category's products, turning slowly from right to left. It stops under the pointer and
 * under the keyboard focus, and for people who asked for less motion it is a still row they scroll (the repeated parts are hidden). With very few
 * pictures it does not turn at all. A category with fewer pictures than fill the column repeats them, so the loop never shows a gap. The row keeps its
 * height when a category has no pictures, so the menu never jumps.
 */
function Thumbs({ items }: { items: MegaThumb[] }) {
  const turns = items.length >= 6;
  const times = turns ? Math.max(1, Math.ceil(COVER_PX / (items.length * THUMB_STEP))) : 1;
  const half = Array.from({ length: times }, (_, k) => items.map((thumb) => ({ thumb, copy: k > 0 }))).flat();
  const seconds = Math.round((half.length * THUMB_STEP) / TURN_PX_PER_SECOND);
  const row = (repeat: boolean) => (
    <ul className="flex shrink-0 gap-3 pr-3" aria-hidden={repeat ? true : undefined}>
      {half.map(({ thumb, copy }, i) => {
        const hidden = repeat || copy;
        return (
          <li key={`${thumb.href}-${i}`} className={`shrink-0 ${copy ? "mega-thumbs-copy" : ""}`} aria-hidden={copy && !repeat ? true : undefined}>
            <Link href={thumb.href} tabIndex={hidden ? -1 : undefined} title={thumb.name} className="block h-[4.5rem] w-[4.5rem] overflow-hidden bg-ground outline-offset-2 hover:outline hover:outline-2 hover:outline-ink">
              <Image src={thumb.imageUrl} alt={hidden ? "" : thumb.name} width={72} height={72} sizes="72px" loading="lazy" className="h-full w-full object-contain text-[0.6875rem] leading-tight" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="mega-thumbs min-h-[6.5rem] overflow-hidden py-3" data-testid="header-mega-thumbs">
      {items.length > 0 && (
        <div className={turns ? "mega-thumbs-track flex w-max" : "flex"} style={turns ? ({ "--mega-turn": `${seconds}s` } as React.CSSProperties) : undefined}>
          {row(false)}
          {turns && row(true)}
        </div>
      )}
    </div>
  );
}
