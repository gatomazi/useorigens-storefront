import type { CSSProperties } from "react";
import type { RegionSlug } from "@/lib/geo/regions";
import { regionThemeStyle } from "@/lib/theme/region-theme";
import { paletaDoMapa } from "./estilo";

/**
 * The CSS variables of the map's panel and controls. The map holds three regions at once, so with nothing picked it wears the brand's own tones (ink
 * and a warm hairline, the structure); once a state or a city is picked it takes the colour of THAT region (the identity). The ground never changes:
 * it is the map's own (`paletaDoMapa().chao`).
 */
const rgbDe = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(" ");

export function temaDoMapa(regiao: RegionSlug | undefined, naMapa: readonly RegionSlug[]): CSSProperties {
  const chao = rgbDe(paletaDoMapa(naMapa).chao);
  if (!regiao) {
    return { "--region-primary": "#000000", "--region-primary-rgb": "0 0 0", "--region-accent": "#c9bfae", "--region-wash": chao } as CSSProperties;
  }
  return { ...regionThemeStyle(regiao), "--region-wash": chao } as CSSProperties;
}
