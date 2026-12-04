import "server-only";
import { storeForRegion } from "../catalog/commerce-mode";
import type { RegionSlug } from "../geo/regions";
import { cachedPagePromotion, cachedProgressivePromotion } from "../ink/promotions-client";
import { postAddKitPayload, type PublicPostAddKit } from "./post-add-kit";
import type { PostAddKitConfig } from "./post-add-kit-schema";
import { readPublished } from "./published";

/** The PUBLISHED "Monte seu kit" of one region (only this region's own document; a draft never reaches the public). */
export function publishedPostAddKit(region: RegionSlug): PostAddKitConfig | undefined {
  const state = readPublished();
  return state.source === "published" ? state.bundle.docs[region]?.postAddKit : undefined;
}

/**
 * The kit of a region at `now` (`v: 1`, see site-config/post-add-kit.ts), for the Worker that draws it in INK's post-add modal. Off = no INK read at all;
 * on = the chosen promotion as INK has it now (cached a few minutes, see ink/promotions-client.ts), so an edit or an end inside INK reaches the page.
 * `forPage`: the caller is an ISR page render (the offer line of a design page), where a live `no-store` read is not allowed (it turned the first render
 * after every start into a 500); the read then goes through Next's data cache and may be up to an hour old, like the page itself.
 */
export async function publicPostAddKit(region: RegionSlug, now: number = Date.now(), forPage = false): Promise<PublicPostAddKit> {
  const config = publishedPostAddKit(region);
  if (!config?.enabled || config.promotionId === undefined) return postAddKitPayload(region, config, null, now);
  const read = forPage ? cachedPagePromotion : cachedProgressivePromotion;
  const promotion = await read(storeForRegion(region), config.promotionId, now);
  return postAddKitPayload(region, config, promotion, now);
}
