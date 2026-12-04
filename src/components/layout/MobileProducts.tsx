"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SOURCES } from "@/lib/analytics/sources";
import { trackGoToInk, trackSelectState } from "@/lib/analytics/track";
import type { MegaCategory, MegaMenuData, MegaPlace, MegaProduct, MegaThumb } from "@/lib/catalog/mega-menu";
import type { RegionSlug } from "@/lib/geo/regions";
import type { NavItemData } from "@/lib/site-config/navigation";

/**
 * "Produtos" on the phone, in two steps inside the full-screen menu (MobileMenu): this block lists the categories and the occasions; touching a
 * category opens its own screen (`ProductsCategory`) with a way back, instead of hanging a second list under the first. The same data as the desktop's big
 * menu (catalog/mega-menu.ts), so what the owner decides in the panel holds on both. Everything here is drawn in the menu's own colours (`currentColor`).
 */
const HEADING = "mb-2 flex items-center gap-2.5 text-[0.8125rem] font-semibold uppercase leading-none tracking-[0.14em]";
const ROW = "flex min-h-14 w-full items-center justify-between gap-3 border-b border-current/15 py-2 text-left";

const Chevron = ({ back = false }: { back?: boolean }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d={back ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6"} />
  </svg>
);

/**
 * The block on the menu's first screen: one row per category (name and what it is), the links that are not a category (a page such as "Personalize") as plain rows
 * after them, then the occasions as chips.
 */
export function ProductsRoot({ menu, extra = [], last = false, onOpen, onNavigate }: { menu: MegaMenuData; extra?: NavItemData[]; /** Nothing but the account comes after it: the account block draws the line, not this one. */ last?: boolean; onOpen: (id: string) => void; onNavigate: () => void }) {
  return (
    <div role="group" aria-labelledby="mobile-products" data-block="products" className={last ? "" : "mb-7 border-b border-current/25 pb-6"}>
      <h2 id="mobile-products" className={HEADING}>
        <span aria-hidden="true" className="inline-block h-[3px] w-5" style={{ background: "var(--region-accent, currentColor)" }} />
        {menu.label}
      </h2>
      <ul>
        {menu.categories.map((category) => (
          <li key={category.id}>
            <button type="button" data-category={category.id} onClick={() => onOpen(category.id)} className={ROW}>
              <span className="min-w-0">
                <span className="block text-[1.25rem] font-semibold leading-snug">{category.label}</span>
                {category.detail && <span className="mt-0.5 block text-[0.9375rem] font-normal leading-snug opacity-80">{category.detail}</span>}
              </span>
              <Chevron />
            </button>
          </li>
        ))}
        {extra.map((item) => (
          <li key={item.href}>
            <Link href={item.href} onClick={onNavigate} className={`${ROW} text-[1.25rem] font-semibold leading-snug`}>
              {item.label}
              <Chevron />
            </Link>
          </li>
        ))}
      </ul>
      {menu.strip.length > 0 && (
        <ul className="flex flex-wrap gap-2 pt-4">
          {menu.strip.map((link) => (
            <li key={link.href}>
              <Link href={link.href} onClick={onNavigate} className="inline-flex min-h-11 items-center border-2 border-current/60 px-3 text-[0.9375rem] font-semibold leading-none">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * A category's own screen: the way back, its name, the way to its page, and what is inside: for the city-made category (Seu Lugar) the city search and
 * the states with some of their cities; for the others its collections, each with what it is. Then a row of its pictures to swipe.
 * `search`: the same "Qual é a sua cidade?" field the menu opens with.
 */
export function ProductsCategory({ category, region, search, onBack, onNavigate }: { category: MegaCategory; region: RegionSlug; search?: ReactNode; onBack: () => void; onNavigate: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  // The screen changed under the thumb: the reading position goes to its name, not to whatever the previous screen had focused.
  useEffect(() => title.current?.focus({ preventScroll: true }), [category.id]);

  // The way to the category's whole page: first for a category of collections; last for the cities, whose first move is the search and the state.
  const viewAll = category.href && (
    <Link href={category.href} onClick={onNavigate} className="mt-5 flex min-h-12 w-full items-center justify-between gap-3 border-2 border-current px-4 text-[1.0625rem] font-semibold">
      Ver tudo de {category.label}
      <Chevron />
    </Link>
  );
  return (
    <section aria-labelledby="mobile-products-category" className="mega-slide" data-testid="mobile-products-category">
      <button type="button" onClick={onBack} className="-ml-2 mb-3 inline-flex min-h-11 items-center gap-1 px-2 text-[1rem] font-semibold" data-testid="mobile-products-back">
        <Chevron back />
        Produtos
      </button>
      <h2 id="mobile-products-category" ref={title} tabIndex={-1} className="font-display text-[2.125rem] font-extrabold uppercase leading-none outline-none">
        {category.label}
      </h2>
      {category.detail && <p className="mt-2 text-[1rem] leading-snug opacity-80">{category.detail}</p>}
      {category.kind === "places" ? (
        <Places category={category} region={region} search={search} onNavigate={onNavigate}>
          {viewAll}
        </Places>
      ) : (
        <>
          {viewAll}
          <Collections category={category} onNavigate={onNavigate} />
        </>
      )}
      {/* A category with nothing inside: its best sellers with their price take the place of the row of pictures. */}
      {category.kind === "collection" && category.subcategories.length === 0 && category.best.length > 0 ? <BestList products={category.best} ranked={category.bestRanked} onNavigate={onNavigate} /> : <Pictures items={category.thumbs} onNavigate={onNavigate} />}
    </section>
  );
}

function Places({ category, region, search, onNavigate, children }: { category: Extract<MegaCategory, { kind: "places" }>; region: RegionSlug; search?: ReactNode; onNavigate: () => void; children?: ReactNode }) {
  const [uf, setUf] = useState(category.places[0]?.uf);
  const place: MegaPlace | undefined = category.places.find((p) => p.uf === uf) ?? category.places[0];
  const track = (p: MegaPlace) => p.trackState && trackSelectState({ state: p.trackState.state, region, source: SOURCES.stateSelector });
  return (
    <>
      {search && <div className="mt-6">{search}</div>}
      {place && (
        <div className="mt-6">
          <h3 className={HEADING}>
            <span aria-hidden="true" className="inline-block h-[3px] w-5" style={{ background: "var(--region-accent, currentColor)" }} />
            Escolha o estado
          </h3>
          <div role="group" aria-label="Estado" className="grid gap-2" style={{ gridTemplateColumns: `repeat(${category.places.length}, minmax(0, 1fr))` }}>
            {category.places.map((p) => {
              const on = p.uf === place.uf;
              return (
                <button key={p.uf} type="button" aria-pressed={on} aria-label={p.label} onClick={() => setUf(p.uf)} className={`flex min-h-16 flex-col items-center justify-center gap-0.5 border-2 px-1 leading-none ${on ? "border-current bg-current/20" : "border-current/50"}`}>
                  <span aria-hidden="true" className="font-display text-[1.5rem] font-extrabold uppercase">{p.uf}</span>
                  {p.detail && <span aria-hidden="true" className="text-[0.75rem] font-normal opacity-80">{p.detail}</span>}
                </button>
              );
            })}
          </div>
          <p className="mt-4 text-[1.0625rem] font-semibold">{place.label}</p>
          <ul className="mt-1" data-testid="mobile-products-cities">
            {place.cities.map((city) => (
              <li key={city.href}>
                <Link href={city.href} onClick={onNavigate} className={`${ROW} min-h-12 text-[1.125rem] font-semibold`}>
                  {city.label}
                  <Chevron />
                </Link>
              </li>
            ))}
            <li>
              <Link href={place.href} onClick={() => { track(place); onNavigate(); }} className={`${ROW} text-[1.0625rem] font-semibold`}>
                <span>
                  Todas as cidades de {place.label}
                  {place.detail && <span className="ml-2 text-[0.9375rem] font-normal opacity-80">{place.detail}</span>}
                </span>
                <Chevron />
              </Link>
            </li>
          </ul>
        </div>
      )}
      {children}
    </>
  );
}

function Collections({ category, onNavigate }: { category: Extract<MegaCategory, { kind: "collection" }>; onNavigate: () => void }) {
  if (category.subcategories.length === 0) return null;
  return (
    <ul className="mt-5">
      {category.subcategories.map((sub) => (
        <li key={sub.href}>
          <Link href={sub.href} onClick={onNavigate} className={ROW}>
            <span className="min-w-0">
              <span className="block text-[1.125rem] font-semibold leading-snug">{sub.label}</span>
              {sub.detail && <span className="mt-0.5 block text-[0.9375rem] font-normal leading-snug opacity-80">{sub.detail}</span>}
            </span>
            <Chevron />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** A row of the category's pictures to swipe sideways (it does not turn by itself: a thumb decides what moves), each one a product. */
function Pictures({ items, onNavigate }: { items: MegaThumb[]; onNavigate: () => void }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-7" data-testid="mobile-products-pictures">
      <h3 className={HEADING}>
        <span aria-hidden="true" className="inline-block h-[3px] w-5" style={{ background: "var(--region-accent, currentColor)" }} />
        Em destaque
      </h3>
      <ul className="-mx-5 flex snap-x scroll-pl-5 gap-3 overflow-x-auto overscroll-x-contain px-5 pb-2">
        {items.map((thumb) => (
          <li key={thumb.href} className="shrink-0 snap-start">
            <Link href={thumb.href} onClick={onNavigate} title={thumb.name} className="block h-28 w-28 overflow-hidden bg-ground text-ink">
              <Image src={thumb.imageUrl} alt={thumb.name} width={112} height={112} sizes="112px" loading="lazy" className="h-full w-full object-contain text-[0.6875rem] leading-tight" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The best sellers of a category with nothing inside, one row each: photo, name and price (the old price struck out while on sale). */
function BestList({ products, ranked, onNavigate }: { products: MegaProduct[]; ranked: boolean; onNavigate: () => void }) {
  return (
    <div className="mt-7" data-testid="mobile-products-best">
      <h3 className={HEADING}>
        <span aria-hidden="true" className="inline-block h-[3px] w-5" style={{ background: "var(--region-accent, currentColor)" }} />
        {ranked ? "Mais vendidos" : "Em destaque"}
      </h3>
      <ul>
        {products.map((p) => (
          <li key={p.id}>
            <a
              href={p.href}
              onClick={() => {
                trackGoToInk({ productId: p.id, sourceSection: SOURCES.menuBestSellers, productName: p.name, destinationUrl: p.href });
                onNavigate();
              }}
              className={`${ROW} justify-start gap-4`}
            >
              <span className="relative block h-[4.5rem] w-[4.5rem] shrink-0 overflow-hidden bg-ground" aria-hidden="true">
                <Image src={p.imageUrl} alt="" fill sizes="72px" quality={70} loading="lazy" className="object-contain" />
              </span>
              <span className="min-w-0">
                <span className="line-clamp-2 block text-[1.0625rem] font-semibold leading-snug">{p.name}</span>
                {p.price && (
                  <span className="mt-0.5 block text-[1rem] font-semibold">
                    {p.price}
                    {p.listPrice && <span className="ml-2 text-[0.875rem] font-normal line-through opacity-70">{p.listPrice}</span>}
                  </span>
                )}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
