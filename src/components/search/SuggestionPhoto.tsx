"use client";

import Image from "next/image";
import { useState } from "react";

const INK_IMAGES = "https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/";

/** A product's photo on the page ground; a failing image leaves an empty tile of the same size, never a broken-image icon. */
export function SuggestionPhoto({ src, alt, onBroken }: { src: string; alt: string; /** The picture could not be loaded: the caller may drop the whole slot instead of leaving an empty tile. */ onBroken?: () => void }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="relative block aspect-square w-full overflow-hidden bg-ground" aria-hidden="true">
      {broken ? null : src.startsWith(INK_IMAGES) ? (
        <Image src={src} alt={alt} fill sizes="(min-width: 640px) 200px, 144px" quality={70} className="object-contain" onError={() => { setBroken(true); onBroken?.(); }} />
      ) : null}
    </span>
  );
}
