import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/**
 * Crawlers that fetch the catalog (above all the artwork images) to train models or build datasets. They honor robots.txt, so a blanket
 * `Disallow` keeps them out; the Cloudflare rule "Block AI bots" enforces it for any that ignore it. The user agents are the product tokens
 * each operator publishes, matched case-insensitively. Nothing here may touch search, social or ad-review bots (Googlebot, AdsBot-Google,
 * facebookexternalhit, TikTokSpider): paid traffic depends on them. Bytespider is left out on purpose, because it belongs to ByteDance, which
 * owns TikTok.
 */
export const AI_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "anthropic-ai",
  "CCBot",
  "PerplexityBot",
  "Amazonbot",
  "Applebot-Extended",
  "cohere-ai",
  "Diffbot",
  "ImagesiftBot",
  "Omgilibot",
];

/**
 * Everything else stays permissive: crawling is allowed everywhere and only the sitemap is announced. Pages that must stay out of the index
 * (/busca, /minhas-estampas, /personalizar, /admin, non-canonical hosts) say so with `noindex` (meta or X-Robots-Tag); a `Disallow` on them
 * would stop Google from ever fetching the page, so it could never read that `noindex`.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: AI_CRAWLERS, disallow: "/" }, { userAgent: "*", allow: "/" }],
    sitemap: `${SITE_URL.replace(/\/$/, "")}/sitemap.xml`,
  };
}
