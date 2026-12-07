import { describe, expect, test } from "vitest";
import robots, { AI_CRAWLERS } from "@/app/robots";

describe("robots.txt", () => {
  test("given the default site URL, when robots is built, then it announces the canonical sitemap", () => {
    expect(robots().sitemap).toBe("https://www.useorigens.com.br/sitemap.xml");
  });

  test("given the rules, when robots is built, then every other crawler is allowed and nothing is disallowed for it", () => {
    const { rules } = robots();
    const list = Array.isArray(rules) ? rules : [rules];
    const everyone = list.find((rule) => rule.userAgent === "*");
    expect(everyone?.allow).toBe("/");
    expect(everyone?.disallow).toBeUndefined();
  });

  test("given the AI crawlers, when robots is built, then they are shut out of the whole site", () => {
    const { rules } = robots();
    const list = Array.isArray(rules) ? rules : [rules];
    const blocked = list.find((rule) => Array.isArray(rule.userAgent));
    expect(blocked?.disallow).toBe("/");
    expect(blocked?.userAgent).toEqual(expect.arrayContaining(["GPTBot", "ClaudeBot", "CCBot", "PerplexityBot"]));
  });

  test("given the AI crawler list, when robots is built, then no search, social or ad-review crawler is shut out", () => {
    const lower = AI_CRAWLERS.map((name) => name.toLowerCase());
    const keeps = [
      "googlebot", "googlebot-image", "adsbot-google", "mediapartners-google", "google-extended", "bingbot", "facebookexternalhit", "facebot",
      "meta-externalagent", "twitterbot", "applebot", "tiktokspider", "bytespider",
    ];
    for (const keep of keeps) {
      expect(lower).not.toContain(keep);
    }
  });
});
