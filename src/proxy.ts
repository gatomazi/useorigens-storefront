// Bootstrap gate (bootstrap review §2): while the catalog snapshot is missing or only partially synced, a
// storefront page would otherwise render "successfully" with zero products — indistinguishable from a
// legitimately empty result. This intercepts real page requests in that state and serves an explicit,
// noindex, 503 maintenance response instead — never a page that looks like a normal (if empty) catalog.
//
// Staging noindex (staging gate §3): a temporary Railway URL must stay out of indexing EVEN AFTER the catalog
// is ready — the 503/noindex above only covers the not-ready window. Once ready, every response still gets
// `X-Robots-Tag: noindex` unless the request's Host matches the canonical `NEXT_PUBLIC_SITE_URL` — so the
// real production domain is unaffected (no header at all there), and a temporary *.up.railway.app address (or
// any other non-canonical host) stays noindexed regardless of readiness, with no separate flag to remember to
// flip. `NEXT_PUBLIC_SITE_URL` must be set to the real intended production domain for this to work — see
// docs/deploy/railway.md.
//
// Named `proxy.ts`, not `middleware.ts`: this Next.js version (16) renamed the convention and made the
// Node.js runtime the default (see node_modules/next/dist/docs/.../proxy.md) — this file relies on that,
// since `catalogReadiness` does a real (cheap) filesystem stat.
//
// Never blocks health or sync: /api/health, /api/ready and /api/admin/catalog-sync are excluded by the
// matcher below, same as static assets — an operator must always be able to check status or trigger a sync
// regardless of readiness.
import { NextResponse, type NextRequest } from "next/server";
import { refusal, scrapeVerdict } from "@/lib/anti-scrape";
import { catalogReadiness } from "@/lib/catalog/readiness";
import { adminConfig, adminHostOf } from "@/lib/admin/config";
import { devAdminEnabled } from "@/lib/admin/dev-guard";
import { decideRoute } from "@/lib/admin/routing";
import { siteUrl } from "@/lib/config/env";
import { apexRedirect, isCanonicalHost } from "@/lib/seo/canonical-host";
import { ENABLED_REGIONS } from "@/lib/site";

function isCanonical(request: NextRequest): boolean {
  try {
    return isCanonicalHost(request.headers.get("host"), siteUrl());
  } catch {
    // siteUrl() throws on a malformed NEXT_PUBLIC_SITE_URL: fail closed (noindex).
    return false;
  }
}

export function proxy(request: NextRequest) {
  // The admin surface lives at /admin on the SAME host as the storefront (ADMIN_HOST). `decideRoute` is the first layer: /admin/** on that
  // host passes with noindex + no-store (and never behind the catalog gate below, since the admin must work while the catalog is missing);
  // on the bare domain it redirects to that host; on any other host it is a plain 404 (except a development server with ADMIN_DEV_MODE).
  // Everything that is not /admin/** is the storefront and is not touched by this block. The Host header only decides which of these
  // cases applies; it is never treated as identity — every admin page, Server Action and route handler authenticates and authorises itself.
  const { pathname } = request.nextUrl;
  // The bare domain (useorigens.com.br) is not a second storefront: its pages move to www (permanent redirect, GET/HEAD only, never the API/MCP/OAuth/feeds/admin).
  // Before everything else, so no cookie, consent or favourites ever settle on the host that is not the canonical one. Cached for a day, not forever: a
  // permanent redirect a browser holds on to would be hard to take back.
  try {
    const apex = apexRedirect({ hostHeader: request.headers.get("host"), pathname, search: request.nextUrl.search, method: request.method, canonicalSiteUrl: siteUrl() });
    if (apex) {
      const response = NextResponse.redirect(apex, 301);
      response.headers.set("Cache-Control", "public, max-age=86400");
      return response;
    }
  } catch {
    // siteUrl() throws on a malformed NEXT_PUBLIC_SITE_URL: no redirect (the rest of this file already fails closed on that).
  }
  // The password-protected editor has its own identity and must work without a catalog or an admin session.
  // Its page and every data/file endpoint authenticate independently; this only excludes it from the storefront gate.
  if (pathname === "/estampas" || pathname.startsWith("/estampas/")) {
    const response = NextResponse.next();
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  const decision = decideRoute({ host: request.headers.get("host") ?? request.nextUrl.host, pathname, adminHost: adminHostOf(), devAdmin: devAdminEnabled() });
  if (decision.action === "not-found") return new Response(null, { status: 404 });
  if (decision.action === "redirect") {
    // The bare domain's /admin goes to the admin host (path and query kept); only ever to the configured host, never to a request-supplied one.
    const config = adminConfig();
    const target = config.mode === "prod" ? new URL(`${decision.pathname}${request.nextUrl.search}`, config.adminOrigin) : null;
    if (!target) return new Response(null, { status: 404 });
    const response = NextResponse.redirect(target, 307);
    for (const [k, v] of Object.entries(decision.headers)) response.headers.set(k, v);
    return response;
  }
  if (decision.headers) {
    const response = NextResponse.next();
    for (const [k, v] of Object.entries(decision.headers)) response.headers.set(k, v);
    return response;
  }

  // CMS images (`/media/<sha256>/<width>.webp`, served only if published) are not storefront pages: never behind the catalog gate.
  if (pathname.startsWith("/media/")) return NextResponse.next();
  // Photos for INK exchanges (`/troca-foto/<id>.<ext>`, src/lib/media/troca-fotos.ts): same, never behind the catalog gate.
  if (pathname.startsWith("/troca-foto/")) return NextResponse.next();
  // OAuth discovery of the MCP connector (docs/mcp/README.md): not a storefront page either; the route handlers decide host and existence.
  if (pathname.startsWith("/.well-known/")) return NextResponse.next();

  // Against the harvesting of the catalog (src/lib/anti-scrape.ts): a page past the ceiling is a 404 and a client walking many pages is refused, both
  // before anything is rendered. Cloudflare's `cf-connecting-ip` and `x-verified-bot` (a Transform Rule that overwrites whatever the client sent)
  // are only believed on the canonical host: anywhere else (the temporary railway.app address) there is no address to count and nobody is exempt.
  const canonical = isCanonical(request);
  const verdict = scrapeVerdict({
    pathname,
    ip: canonical ? request.headers.get("cf-connecting-ip") : null,
    fetchOnly: request.headers.has("rsc") || request.headers.has("next-router-prefetch") || request.nextUrl.searchParams.has("_rsc"),
    verifiedBot: canonical && request.headers.get("x-verified-bot") === "true",
    now: Date.now(),
  });
  if (verdict.action !== "allow") return refusal(verdict);

  const { ready } = catalogReadiness(ENABLED_REGIONS);

  if (!ready) {
    return new Response(
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">` +
        `<title>Use Origens — Preparando o catálogo</title>` +
        `<meta name="viewport" content="width=device-width, initial-scale=1"></head>` +
        `<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1.5rem;line-height:1.5">` +
        `<h1>Só um instante.</h1>` +
        `<p>Estamos preparando o catálogo desta loja. Volte em alguns minutos.</p>` +
        `</body></html>`,
      {
        status: 503,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "X-Robots-Tag": "noindex",
          "Cache-Control": "no-store",
          "Retry-After": "60",
        },
      },
    );
  }

  const response = NextResponse.next();
  if (!isCanonical(request)) response.headers.set("X-Robots-Tag", "noindex");
  return response;
}

export const config = {
  // `/api/**` stays OUT of the proxy, exactly as before: matching it changed how the static, ISR-cached search index route is served and
  // broke the empty-catalog guarantee (scripts/verify-bootstrap.mts caught it: the index was served as 200 instead of 503). Consequence,
  // documented in docs/admin/cms-v1-round6.md: the public read-only API (/api/cidades/*) also answers on the admin host; it serves data
  // the storefront already publishes, and every admin route is under /admin/** where the checks above apply.
  matcher: ["/((?!api|_next/static|_next/image|brand/|favicon.ico|robots.txt|sitemap.xml).*)"],
};
