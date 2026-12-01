import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { RequestStore } from "@/lib/customization/requests";
import type { Customizer } from "@/lib/site-config/schema";

const state = vi.hoisted(() => ({ ip: "10.0.0.1", model: null as Customizer | null, store: null as RequestStore | null, ink: vi.fn(), start: vi.fn(), productStore: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": state.ip }) }));
vi.mock("@/lib/customization/server", () => ({ requestStoreOrNull: () => state.store, requestSecret: () => "unit-test-reference-secret-only" }));
vi.mock("@/lib/pages/public", () => ({ publishedFor: () => ({ region: "sul", bundle: { docs: { sul: { customizers: [state.model] } } } }) }));
vi.mock("@/lib/customization/products-server", () => ({
  inkProductClientFor: (...a: unknown[]) => state.ink(...a),
  productStoreOrNull: (...a: unknown[]) => state.productStore(...a),
  startProductJob: (...a: unknown[]) => state.start(...a),
  missingProductTable: () => false,
}));

import { submitCustomizationAction } from "@/app/[region]/personalizar/actions";
import { fileRequestStore } from "@/lib/customization/file-store";

const contact = { name: "Ana Souza", whatsapp: "(51) 99999-1234", confirm: true };
const bairro: Customizer = {
  id: "cz-bairro", slug: "seu-bairro", name: "Seu bairro", source: { store: "use-sul", collectionId: 1 }, previewMode: "mockupWithTextSummary", active: true, version: 1,
  pageMockup: { assetId: "img", alt: "Camiseta", decorative: false },
  // A direct purchase left ON in the document must change nothing: this model has no art, and a request never makes a product.
  directPurchase: { enabled: true, price: "119.90" },
  fields: [
    { key: "cidade", label: "Cidade", required: true, maxLength: 60, position: 1, type: "city" },
    { key: "bairro", label: "Bairro", required: true, maxLength: 60, position: 2, type: "text" },
  ],
};
const send = (fields: Record<string, string>, key: string) => submitCustomizationAction({ region: "sul", slug: "seu-bairro", idempotencyKey: key, fields, contact });
const ok = { cidade: "São Leopoldo/RS", bairro: "Scharlau" };

describe("a request never talks to INK, and the neighbourhood form keeps its limits", () => {
  let directory: string;
  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "origens-request-safety-"));
    state.store = fileRequestStore(path.join(directory, "requests.json"));
  });
  afterAll(async () => { await rm(directory, { recursive: true, force: true }); });
  beforeEach(() => {
    state.model = bairro;
    state.ip = `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`; // each test its own visitor: the rate limit is per IP
    for (const spy of [state.ink, state.start, state.productStore]) spy.mockReset();
  });

  test("sending a request, valid or not, never builds the INK client, opens the product table or starts a product job", async () => {
    expect(await send(ok, "safety-key-valid-000001")).toMatchObject({ ok: true });
    expect(await send({ ...ok, bairro: "" }, "safety-key-empty-000002")).toMatchObject({ ok: false });
    expect(state.ink).not.toHaveBeenCalled();
    expect(state.productStore).not.toHaveBeenCalled();
    expect(state.start).not.toHaveBeenCalled();
  });

  test("the same holds for a model with the art editor and direct purchase on: the request path never reaches INK either", async () => {
    const T = "1793300715844-02b539b5-caf7-4e18-b9cf-0a245d34827c";
    state.model = { ...bairro, fields: [], studioArts: [{ label: "A", versions: [{ templateId: T }] }] };
    await submitCustomizationAction({ region: "sul", slug: "seu-bairro", idempotencyKey: "safety-key-studio-000003", contact, artwork: { templateId: T, layers: [] } });
    expect(state.ink).not.toHaveBeenCalled();
    expect(state.productStore).not.toHaveBeenCalled();
    expect(state.start).not.toHaveBeenCalled();
  });

  test("an empty or blank neighbourhood, markup, a line break, an invisible character or more than 60 characters are refused, each on the neighbourhood only", async () => {
    let n = 10;
    for (const bad of ["", "   ", "<script>", "<b>Centro</b>", "Centro\nNovo", "Cen​tro", "Cen\u0000tro", "x".repeat(61)]) {
      const r = await send({ ...ok, bairro: bad }, `safety-key-bad-${String(n++).padStart(6, "0")}`);
      expect(r).toMatchObject({ ok: false, errors: [expect.objectContaining({ key: "bairro" })] });
    }
    expect(await send({ ...ok, bairro: "x".repeat(60) }, "safety-key-long-000099")).toMatchObject({ ok: true });
  });

  test("an extra field that the model does not have is refused (nothing outside the model reaches the queue)", async () => {
    expect(await send({ ...ok, cpf: "123" }, "safety-key-extra-000004")).toMatchObject({ ok: false, errors: [{ key: "cpf", message: "campo desconhecido" }] });
  });

  test("the same key twice stores one request; the eleventh try in a row from one visitor is turned away", async () => {
    const before = (await state.store!.list({}, 100, 0)).total;
    const first = await send(ok, "safety-key-repeat-00005");
    const again = await send(ok, "safety-key-repeat-00005");
    expect(first).toMatchObject({ ok: true, duplicate: false });
    expect(again).toMatchObject({ ok: true, duplicate: true, reference: (first as { reference: string }).reference });
    expect((await state.store!.list({}, 100, 0)).total).toBe(before + 1);
    let last;
    for (let i = 0; i < 10; i++) last = await send({ ...ok, bairro: `Bairro ${i}` }, `safety-key-flood-${String(i).padStart(6, "0")}`);
    expect(last).toMatchObject({ ok: false, message: expect.stringContaining("Muitas tentativas") });
  });
});
