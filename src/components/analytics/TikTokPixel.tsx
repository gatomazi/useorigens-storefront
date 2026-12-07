"use client";

import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { withoutCartRef } from "@/lib/cart-mirror/url";
import { useConsent } from "@/lib/consent/ConsentProvider";
import { measurementAllowed } from "@/lib/consent/policy";
import { tiktokPixelId } from "@/lib/config/public-env";

declare global {
  interface Window {
    ttq?: { page: () => void; revokeConsent?: () => void; grantConsent?: () => void; load?: (id: string) => void };
  }
}

/**
 * TikTok Pixel (TikTok Ads), gated exactly like `MetaPixel.tsx` / `MicrosoftClarity.tsx`: while measurement isn't allowed this renders nothing at all —
 * no <Script>, no analytics.tiktok.com request. Unset env (`NEXT_PUBLIC_TIKTOK_PIXEL_ID`) = nothing at all. One pixel covers the whole site: the page
 * view is the only event sent from here (`ttq.page()`); purchase happens on the INK store, which has its own pixel.
 *
 * The bootstrap is TikTok's own snippet, minus the trailing `ttq.page()` on purpose (same as Meta's PageView): the bootstrap only defines the queue
 * (`ttq.page()` can be called at any time, even before events.js arrives) and `ttq.load()`. The page view fires from ONE place, the effect below, with the
 * `lastTracked` guard so a URL is reported once: on the first accepted render (the <Script>'s own effect runs first, being a child, so `ttq` already exists)
 * and once per real App Router navigation (the TikTok SDK does not follow client-side navigations by itself). It is deliberately NOT tied to the Script's
 * `onReady`: that fires again whenever the Script remounts, which on a re-accept would send the page view BEFORE `grantConsent`. The cart token never
 * reaches it: `CartRefCapture` strips `?cart_ref` from the address bar on hydration, before this afterInteractive script runs.
 *
 * Revocation while already loaded this session (strict consent gate only): TikTok's own consent API (`revokeConsent`), and the last URL is forgotten so
 * nothing resumes silently; accepting again calls `grantConsent`. Nothing earlier is replayed.
 */
export function TikTokPixel() {
  const pixelId = tiktokPixelId();
  const { record } = useConsent();
  const accepted = measurementAllowed(record); // true from the start unless the strict consent gate is on (src/lib/consent/policy.ts)
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastTracked = useRef<string | null>(null);
  const wasAccepted = useRef(false);
  const revokedThisSession = useRef(false);

  const query = withoutCartRef(searchParams?.toString() ?? ""); // the cart token never reaches analytics
  const currentUrl = pathname + (query ? `?${query}` : "");

  const trackPage = () => {
    if (!accepted || !pixelId || typeof window.ttq?.page !== "function") return; // bootstrap not run yet (the effect runs again when it has)
    if (lastTracked.current === currentUrl) return;
    lastTracked.current = currentUrl;
    window.ttq.page();
  };

  useEffect(() => {
    if (wasAccepted.current && !accepted && typeof window.ttq?.revokeConsent === "function") {
      window.ttq.revokeConsent();
      lastTracked.current = null;
      revokedThisSession.current = true;
    } else if (!wasAccepted.current && accepted && revokedThisSession.current && typeof window.ttq?.grantConsent === "function") {
      window.ttq.grantConsent();
      revokedThisSession.current = false;
    }
    wasAccepted.current = accepted;
  }, [accepted]);

  useEffect(trackPage, [accepted, pixelId, currentUrl]);

  if (!pixelId || !accepted) return null;

  return (
    <Script
      id="tiktok-pixel"
      strategy="afterInteractive"
      dangerouslySetInnerHTML={{
        // TikTok's own snippet with `if(w[t]&&w[t].load)return;` (the same guard as Meta's shim and Clarity's) so the bootstrap — and the load — only ever
        // run once, and the trailing `ttq.page()` removed (see above). The ID is validated by tiktokPixelId() (uppercase alphanumerics only).
        __html: `
!function (w, d, t) {
  if(w[t]&&w[t].load)return;
  w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(
var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};n=document.createElement("script")
;n.type="text/javascript",n.async=!0,n.src=r+"?sdkid="+e+"&lib="+t;e=document.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};
  ttq.load('${pixelId}');
}(window, document, 'ttq');
`,
      }}
    />
  );
}
