import type { Customizer, DirectPurchase } from "../site-config/schema";

/**
 * The "only requests" switch of the personalization section. While INK's product API is off (it refuses to create products), no model may try to
 * make a product: every model receives a REQUEST that the team answers by hand. A runtime variable of the server (no deploy, no CMS publish): turning
 * it off brings direct purchase back as each model has it in the panel. Pure; `env` is injectable for the tests.
 */
export const REQUEST_ONLY_ENV = "PERSONALIZACAO_SO_SOLICITACAO";

export function requestOnly(env: Record<string, string | undefined> = process.env): boolean {
  const value = env[REQUEST_ONLY_ENV]?.trim().toLowerCase();
  return value === "on" || value === "1" || value === "true";
}

/**
 * What a model sells directly, after the switch: its `directPurchase` when it is on for the model and the switch is off, otherwise nothing. The one
 * place that decides it — the page and the server action both ask here, so they never disagree about whether a product would be made.
 */
export function effectiveDirectPurchase(model: Pick<Customizer, "directPurchase">, env: Record<string, string | undefined> = process.env): DirectPurchase | undefined {
  const direct = model.directPurchase;
  return direct?.enabled && !requestOnly(env) ? direct : undefined;
}
