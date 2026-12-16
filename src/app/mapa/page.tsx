import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { MapaLoader } from "@/components/mapa/MapaLoader";
import { REGIONS } from "@/lib/geo/regions";
import { mapaAtivo } from "@/lib/mapa/flag";

// Full-screen map: the page reaches the phone's edges (cover) and the browser never zooms the page itself while you pinch the map.
export const viewport: Viewport = { themeColor: "#f2f2f0", width: "device-width", initialScale: 1, viewportFit: "cover" };

// The flag is a runtime switch (src/lib/mapa/flag.ts): rendered per request.
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  // A prototype nobody links to: out of search results even while it is on.
  return { title: "Mapa das origens | Use Origens", description: "Veja no mapa as cidades com camiseta Use Origens.", robots: { index: false, follow: false } };
}

export default function MapaPage() {
  if (!mapaAtivo()) notFound();
  // The prototype covers the Sul only; the region is a prop so Norte/Centro-Oeste are a data change, not a rewrite.
  return (
    <main id="conteudo">
      <MapaLoader region="sul" ufsDaRegiao={REGIONS.sul.ufs} />
    </main>
  );
}
