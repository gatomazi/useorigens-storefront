"use client";

import dynamic from "next/dynamic";
import type { RegionSlug } from "@/lib/geo/regions";
import styles from "./mapa.module.css";

// MapLibre (~1 MB) and its stylesheet load only here, on /mapa, and only in the browser: no other page of the store ships a byte of it.
const MapaCidades = dynamic(() => import("./MapaCidades"), {
  ssr: false,
  loading: () => (
    <p className={styles.aviso} role="status">
      Abrindo o mapa…
    </p>
  ),
});

export function MapaLoader({ region, ufsDaRegiao }: { region: RegionSlug; ufsDaRegiao: readonly string[] }) {
  return <MapaCidades region={region} ufsDaRegiao={ufsDaRegiao} />;
}
