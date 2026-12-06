"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { trackGoToInk, type GoToInkParams } from "@/lib/analytics/track";

/**
 * A link of the home's opening to a product: the storefront page through `next/link`, or — when the design's own page is closed
 * (src/lib/catalog/design-page.ts), so `track` is set — a plain `<a>` to the INK product that reports GoToInk on the real click, the same as a
 * city card that goes straight to INK (FamilyCardView). One cross-origin navigation in the same tab; nothing is prefetched.
 */
export function HeroLink({ href, track, className, style, children }: { href: string; track?: GoToInkParams; className?: string; style?: CSSProperties; children: ReactNode }) {
  if (!track) {
    return (
      <Link href={href} className={className} style={style}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} onClick={() => trackGoToInk(track)} className={className} style={style}>
      {children}
    </a>
  );
}
