import { beforeEach, describe, expect, test, vi } from "vitest";
import { effectiveDirectPurchase, requestOnly, REQUEST_ONLY_ENV } from "@/lib/customization/request-only";
import type { Customizer } from "@/lib/site-config/schema";

const state = vi.hoisted(() => ({ client: vi.fn(), store: vi.fn(), model: null as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }) }));
vi.mock("@/lib/admin/auth/rate-limit", () => ({ allow: () => true }));
vi.mock("@/lib/pages/public", () => ({ publishedFor: () => ({ region: "sul", bundle: { docs: { sul: { customizers: [state.model] } } } }) }));
vi.mock("@/lib/customization/products-server", () => ({
  inkProductClientFor: (...a: unknown[]) => state.client(...a),
  productStoreOrNull: (...a: unknown[]) => state.store(...a),
  startProductJob: vi.fn(),
  missingProductTable: () => false,
}));

const DIRECT = { enabled: true, price: "119.90" };
const env = (value?: string) => (value === undefined ? {} : { [REQUEST_ONLY_ENV]: value });

describe('the "only requests" switch', () => {
  test("is on only for on / 1 / true, in any case and with spaces; anything else, or nothing, leaves direct purchase as each model has it", () => {
    for (const on of ["on", "ON", " On ", "1", "true", "TRUE"]) expect(requestOnly(env(on))).toBe(true);
    for (const off of [undefined, "", "off", "0", "false", "sim", "onn"]) expect(requestOnly(env(off))).toBe(false);
  });

  test("a model that sells directly keeps it while the switch is off, and loses it while it is on; a model that does not sell directly never gets it", () => {
    const sells = { directPurchase: DIRECT } as Pick<Customizer, "directPurchase">;
    expect(effectiveDirectPurchase(sells, env())).toBe(DIRECT);
    expect(effectiveDirectPurchase(sells, env("on"))).toBeUndefined();
    expect(effectiveDirectPurchase({ directPurchase: { ...DIRECT, enabled: false } }, env())).toBeUndefined();
    expect(effectiveDirectPurchase({}, env())).toBeUndefined();
    expect(effectiveDirectPurchase({}, env("on"))).toBeUndefined();
  });
});

describe("the server action that makes products", () => {
  const T = "1793300715844-02b539b5-caf7-4e18-b9cf-0a245d34827c";
  const call = async () => (await import("@/app/[region]/personalizar/actions")).startProductsAction({ region: "sul", slug: "placa", artwork: { templateId: T, fields: {} } });
  beforeEach(() => {
    vi.unstubAllEnvs();
    state.client.mockReset().mockReturnValue(null); // INK unreachable: whatever reaches it stops there, never creating anything
    state.store.mockReset().mockReturnValue({});
    state.model = {
      id: "cz-placa", slug: "placa", name: "Placa", source: { store: "use-sul", collectionId: 1 }, fields: [], previewMode: "mockupWithTextSummary", active: true, version: 1,
      pageMockup: { assetId: "img", alt: "", decorative: false }, studioArts: [{ label: "A", versions: [{ templateId: T }] }], directPurchase: DIRECT,
    };
  });

  test("with the switch on, the action answers with the request fallback before it touches the INK client or the product table", async () => {
    vi.stubEnv(REQUEST_ONLY_ENV, "on");
    expect(await call()).toMatchObject({ ok: false, fallback: true });
    expect(state.client).not.toHaveBeenCalled();
    expect(state.store).not.toHaveBeenCalled();
  });

  test("with the switch off, the same call does reach the INK client (so it was the switch that stopped it)", async () => {
    expect(await call()).toMatchObject({ ok: false, fallback: true });
    expect(state.client).toHaveBeenCalledTimes(1);
  });
});
