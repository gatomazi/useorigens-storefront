// The QA hook of the interactive map (src/components/mapa/MapaCidades.tsx exposes the live map as `window.__mapa` outside production builds), as the e2e
// suites use it: tests/e2e/mapa.spec.ts (Sul only) and tests/e2e-regions/mapa-regioes.spec.ts (the three regions).
export {};

declare global {
  interface Window {
    __mapa?: {
      loaded(): boolean;
      isMoving(): boolean;
      areTilesLoaded(): boolean;
      getZoom(): number;
      jumpTo(o: { zoom: number; center: [number, number] }): void;
      panBy(offset: [number, number], o: { duration: number }): void;
      getPaintProperty(layer: string, name: string): unknown;
      project(c: [number, number]): { x: number; y: number };
      queryRenderedFeatures(o: { layers: string[] }): { properties: Record<string, unknown> }[];
      querySourceFeatures(s: string): { properties: Record<string, unknown>; geometry: { coordinates: [number, number] } }[];
    };
  }
}
