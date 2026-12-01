import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type { RequestStore } from "@/lib/customization/requests";
import type { Customizer } from "@/lib/site-config/schema";

const state = vi.hoisted(() => ({ model: null as Customizer | null, store: null as RequestStore | null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }) }));
vi.mock("@/lib/admin/auth/rate-limit", () => ({ allow: () => true }));
vi.mock("@/lib/customization/server", () => ({ requestStoreOrNull: () => state.store, requestSecret: () => "unit-test-reference-secret-only" }));
vi.mock("@/lib/pages/public", () => ({ publishedFor: (region: string) => (region === "sul" ? { region: "sul", bundle: { docs: { sul: { customizers: [state.model] } } } } : null) }));

import { submitCustomizationAction } from "@/app/[region]/personalizar/actions";
import { fileRequestStore } from "@/lib/customization/file-store";

describe('pedido do modelo "Seu bairro": cidade da lista do IBGE e bairro, só solicitação', () => {
  let directory: string;
  const contact = { name: "Ana Souza", whatsapp: "(51) 99999-1234", confirm: true };
  const input = (fields: Record<string, string>, key: string) => ({ region: "sul", slug: "seu-bairro", idempotencyKey: key, fields, contact });
  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "origens-city-request-"));
    state.store = fileRequestStore(path.join(directory, "requests.json"));
    state.model = {
      id: "cz-bairro", slug: "seu-bairro", name: "Seu bairro", source: { store: "use-sul", collectionId: 1 }, previewMode: "mockupWithTextSummary", active: true, version: 1,
      pageMockup: { assetId: "img", alt: "Camiseta", decorative: false },
      fields: [
        { key: "cidade", label: "Cidade", required: true, maxLength: 60, position: 1, type: "city" },
        { key: "bairro", label: "Bairro", required: true, maxLength: 60, position: 2, type: "text" },
      ],
    };
  });
  afterAll(async () => { await rm(directory, { recursive: true, force: true }); });

  test("guarda a cidade como \"Nome/UF\", mostra \"Nome (UF)\" e o bairro em linhas separadas, sem criar nada fora da fila", async () => {
    const result = await submitCustomizationAction(input({ cidade: "São Leopoldo/RS", bairro: "  Scharlau " }, "bairro-key-valid-0001"));
    expect(result).toMatchObject({ ok: true, summary: [{ label: "Cidade", value: "São Leopoldo (RS)" }, { label: "Bairro", value: "Scharlau" }] });
    const [stored] = (await state.store!.list({}, 20, 0)).rows;
    expect(stored).toMatchObject({ status: "received", customizerSlug: "seu-bairro", values: { fields: { cidade: "São Leopoldo/RS", bairro: "Scharlau" }, lines: [] } });
    expect(stored.snapshot.fields.map((f) => f.type)).toEqual(["city", "text"]);
  });

  test("recusa uma cidade fora da lista do IBGE, mesmo com a forma certa, e uma cidade digitada sem a UF, sem salvar", async () => {
    const before = (await state.store!.list({}, 20, 0)).total;
    const invented = await submitCustomizationAction(input({ cidade: "Cidade Inventada/RS", bairro: "Centro" }, "bairro-key-fake-0002"));
    expect(invented).toMatchObject({ ok: false, errors: [{ key: "cidade", message: "Cidade: escolha a cidade na lista" }] });
    const typed = await submitCustomizationAction(input({ cidade: "São Leopoldo", bairro: "Centro" }, "bairro-key-noUF-0003"));
    expect(typed).toMatchObject({ ok: false, errors: [{ key: "cidade", message: "Cidade: escolha a cidade na lista" }] });
    expect((await state.store!.list({}, 20, 0)).total).toBe(before);
  });
});
