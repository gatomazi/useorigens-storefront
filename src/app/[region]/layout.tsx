import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CartRefCapture } from "@/components/cart-mirror/CartRefCapture";
import { CampaignCarry } from "@/components/analytics/CampaignCarry";
import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";
import { MetaPixel } from "@/components/analytics/MetaPixel";
import { MicrosoftClarity } from "@/components/analytics/MicrosoftClarity";
import { TikTokPixel } from "@/components/analytics/TikTokPixel";
import { ConsentBanner } from "@/components/consent/ConsentBanner";
import { PromoFab } from "@/components/promotions/PromoFab";
import { OfferPopupLoader } from "@/components/promotions/OfferPopupLoader";
import { AssistantFab } from "@/components/assistant/AssistantFab";
import { ProductTracker } from "@/components/customization/ProductTracker";
import { ConsentProvider } from "@/lib/consent/ConsentProvider";
import { AnnouncementBar, Footer, Header } from "@/components/layout/SiteChrome";
import { getCatalog } from "@/lib/catalog/repository";
import type { Metadata } from "next";
import { isRegionSlug, type RegionSlug } from "@/lib/geo/regions";
import { regionThemeStyle } from "@/lib/theme/region-theme";
import { regionChrome } from "@/lib/site-config/chrome";
import { hasEditorialChrome } from "@/lib/site-config/schema";
import { isRegionLaunched } from "@/lib/regions/launched";
import { publishedTracking } from "@/lib/site-config/tracking";
import { cartRegionFor, commercePlan, regionCarryFor } from "@/lib/catalog/commerce-mode";

// No region page is prebuilt: this layout reads the catalog snapshot (header count, footer sync date), and the
// snapshot lives on the runtime Volume, which does not exist at `next build` time. Prebuilding `/sul` baked an
// empty catalog ("0 cidades", no hero products) into the cached HTML until the next revalidation. Rendering on
// first request (then ISR-cached) is the same pattern the state, city and PDP routes already use.
export function generateStaticParams() {
  return [];
}

/** Each store shows its own logo as the tab icon (`icons` replaces the root layout's generic one; pages that set other metadata keep it). */
const ICON_FILE: Record<RegionSlug, string> = { sul: "sul", norte: "norte", "centro-oeste": "centro" };

export async function generateMetadata({ params }: { params: Promise<{ region: string }> }): Promise<Metadata> {
  const { region } = await params;
  if (!isRegionSlug(region)) return {};
  const file = ICON_FILE[region];
  return {
    icons: {
      icon: [
        { url: `/brand/icon-${file}-32.png`, sizes: "32x32", type: "image/png" },
        { url: `/brand/logo-${file}.png`, sizes: "192x192", type: "image/png" },
      ],
      apple: [{ url: `/brand/apple-touch-${file}.png`, sizes: "180x180", type: "image/png" }],
    },
  };
}

export default async function RegionLayout({ children, params }: { children: React.ReactNode; params: Promise<{ region: string }> }) {
  const { region } = await params;
  if (!isRegionSlug(region) || !isRegionLaunched(region)) notFound();

  const catalog = getCatalog();
  const tracking = publishedTracking(region);
  // The CMS palette (global or the region's own) as CSS variables over the region's; empty, and so a no-op, when nothing is configured.
  const { cssVars, homeTheme } = regionChrome(region);
  return (
    <ConsentProvider>
      {/* The cart lives in the store that sells (commerce-mode.ts): the region's own in multi-store, the single store's otherwise. */}
      <CartRefCapture region={cartRegionFor(region)} />
      <CampaignCarry region={regionCarryFor(region)} />
      <div data-region={region} data-home-theme={homeTheme ?? "original"} style={{ ...regionThemeStyle(region), ...cssVars, ...(cssVars["--ground"] ? { background: "var(--ground)" } : {}), ...(cssVars["--ink"] ? { color: "var(--ink)" } : {}) }} className="relative">
        {commercePlan().simulation && (
          // Local preview only (COMMERCE_SIMULATION=on): never rendered in production, where a simulation snapshot is refused.
          <p role="note" className="bg-[#fde68a] px-4 py-2 text-center text-[0.8125rem] font-semibold text-black">
            Prévia local da loja única (simulação): estampas ainda ocultas na INK aparecem sem botão de compra.
          </p>
        )}
        <AnnouncementBar region={region} cityCount={catalog.coveredCityIds(region).size} />
        <Header region={region} />
        <main id="conteudo">{children}</main>
        <Footer region={region} syncedAt={catalog.syncedAt} onBrand={hasEditorialChrome(homeTheme)} />
      </div>
      {/* useSearchParams inside MetaPixel/GoogleAnalytics/TikTokPixel needs a Suspense boundary so the rest of the tree can still prerender. */}
      <Suspense fallback={null}>
        <MetaPixel pixelId={tracking?.metaPixelId} />
        <GoogleAnalytics measurementId={tracking?.ga4MeasurementId} />
        <TikTokPixel />
      </Suspense>
      <MicrosoftClarity region={region} />
      <ConsentBanner region={region} />
      {/* Coupons and promotions of THIS region (CMS, published only); renders nothing when there are none or anything fails. */}
      <PromoFab key={region} region={region} />
      {/* The progressive offer of THIS region (CMS "Popup da oferta", published only): opens once every 7 days, never over a menu or a dialog. */}
      <OfferPopupLoader key={`offer-${region}`} region={region} />
      {/* The help chat of THIS region ("Pergunte aqui" by default, CMS, published only): renders nothing when it is off or anything fails. */}
      {/* Outside the region wrapper (fixed, like the coupons): it gets the region's colours here, so its button wears the header's colour. */}
      <div className="contents" style={{ ...regionThemeStyle(region), ...cssVars }}>
        <AssistantFab key={`assistant-${region}`} region={region} />
        {/* A direct purchase still being made (kept in this browser): a reminder on every page that blinks once the shirt is ready. */}
        <ProductTracker />
      </div>
    </ConsentProvider>
  );
}
