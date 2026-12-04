import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type { RequestStore } from "@/lib/customization/requests";
import type { Customizer } from "@/lib/site-config/schema";
import type { PrintProject } from "@/lib/print-studio/model";

const state = vi.hoisted(() => ({ model: null as Customizer | null, store: null as RequestStore | null, base: null as PrintProject | null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }) }));
vi.mock("@/lib/admin/auth/rate-limit", () => ({ allow: () => true }));
vi.mock("@/lib/customization/server", () => ({ requestStoreOrNull: () => state.store, requestSecret: () => "unit-test-reference-secret-only" }));
vi.mock("@/lib/customization/artwork-server", async () => ({
  loadArtworkBase: async (id: string) => (id.startsWith("1792427199") ? state.base : null),
  checkArtworkInput: (await import("@/lib/customization/artwork")).validateArtworkInput,
}));
vi.mock("@/lib/pages/public", () => ({ publishedFor: (region: string) => region === "sul" ? { region: "sul", bundle: { docs: { sul: { customizers: [state.model] } } } } : null }));

import { submitCustomizationAction } from "@/app/[region]/personalizar/actions";
import { composeArtwork } from "@/lib/customization/artwork";
import { fileRequestStore } from "@/lib/customization/file-store";
import { lendas, templateId } from "../fixtures/lendas-base";

describe("solicitação do Lendas: arte com cor por linha e volta ao formulário de linhas", () => {
  let directory: string;
  const contact = { name: "Ana Souza", email: "ana@example.com", confirm: true };
  const send = (key: string, extra: Record<string, unknown>) => submitCustomizationAction({ region: "sul", slug: "lendas", idempotencyKey: key, contact, ...extra });
  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "origens-lendas-request-"));
    state.store = fileRequestStore(path.join(directory, "requests.json"));
    state.base = lendas();
    state.model = {
      id: "cz-lendas", slug: "lendas", name: "Lendas", source: { store: "use-sul", collectionId: 1 }, fields: [],
      lineGroup: { key: "linhas", label: "Linhas da camiseta", lineLabel: "Linha {n}", min: 1, initial: 4, max: 6, maxLength: 18 },
      studioArts: [{ label: "Lendas", versions: [{ templateId }] }], previewMode: "mockupWithTextSummary", active: true, version: 3,
    };
  });
  afterAll(async () => { await rm(directory, { recursive: true, force: true }); });

  test("guarda o texto e a cor de cada linha e conta a solicitação com o nome da cor, sem as linhas vazias", async () => {
    const result = await send("lendas-request-key-number-1", { artwork: { templateId, fields: { linha1: "Pai,", linha2: "Gaúcho", cor2: "#026495", linha3: "Pescador" } } });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary).toEqual(expect.arrayContaining([
      { label: "Linha 1", value: "Pai," }, { label: "Cor da linha 1", value: "Laranja" },
      { label: "Linha 2", value: "Gaúcho" }, { label: "Cor da linha 2", value: "Azul" },
      { label: "Linha 3", value: "Pescador" }, { label: "Cor da linha 3", value: "Verde-azulado" },
    ]));
    expect(result.summary.some((line) => line.label === "Texto na arte")).toBe(false); // cada linha já está listada pelo seu campo
    // Linha vazia e a cor dela não entram no resumo.
    expect(result.summary.some((line) => /^(Cor da )?[Ll]inha [456]$/.test(line.label) || line.value === "")).toBe(false);
    const [stored] = (await state.store!.list({}, 20, 0)).rows;
    const artwork = stored.values.artwork!;
    expect(artwork.fields?.find((f) => f.id === "cor2")).toMatchObject({ value: "#026495", display: "Azul" });
    expect(artwork.layers.slice(0, 3).map((l) => [l.text, l.color])).toEqual([["PAI,", "#d46a3a"], ["GAÚCHO", "#026495"], ["PESCADOR", "#2f6f68"]]);
    // O painel recompõe a mesma arte a partir da base e das camadas guardadas.
    const layers = composeArtwork(state.base!, artwork.layers).layers;
    expect(layers.map((l) => (l.kind === "text" ? l.color : ""))[1]).toBe("#026495");
  });

  test("recusa cor fora da paleta e linha depois de um buraco, e não guarda nada", async () => {
    const before = (await state.store!.list({}, 20, 0)).total;
    expect(await send("lendas-request-key-number-2", { artwork: { templateId, fields: { linha1: "Pai", cor1: "#123456" } } })).toMatchObject({ ok: false, errors: [{ key: "artwork.cor1", message: expect.stringContaining("cores da lista") }] });
    expect(await send("lendas-request-key-number-3", { artwork: { templateId, fields: { linha1: "Pai", linha3: "Lenda" } } })).toMatchObject({ ok: false, errors: [{ key: "artwork.linha2", message: expect.stringContaining("Preencha a linha 2") }] });
    expect((await state.store!.list({}, 20, 0)).total).toBe(before);
  });

  test("sem arte (a base não abriu e a página mostrou as linhas de hoje), a solicitação das linhas é aceita", async () => {
    const result = await send("lendas-request-key-number-4", { lines: ["PAI", "GAÚCHO", "PESCADOR", "CHURRASQUEIRO"] });
    expect(result.ok).toBe(true);
    const stored = (await state.store!.list({}, 20, 0)).rows.find((r) => r.values.lines.length === 4)!;
    expect(stored.values.artwork).toBeUndefined();
    expect(stored.values.lines).toEqual(["PAI", "GAÚCHO", "PESCADOR", "CHURRASQUEIRO"]);
  });

  test("um modelo só com editor de arte, sem formulário próprio, continua exigindo a arte", async () => {
    const full = state.model!;
    state.model = { ...full, lineGroup: undefined };
    try {
      expect(await send("lendas-request-key-number-5", { fields: {}, lines: [] })).toMatchObject({ ok: false, message: expect.stringContaining("arte deste modelo mudou") });
    } finally { state.model = full; }
  });
});
