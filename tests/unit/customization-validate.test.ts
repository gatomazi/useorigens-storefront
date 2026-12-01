import { describe, expect, test } from "vitest";
import { initialValues, lineLabelOf, normalizeValue, snapshotOf, summaryOf, validateSubmission } from "@/lib/customization/validate";
import { validateCustomizer, type Customizer } from "@/lib/site-config/schema";

const base = { id: "cz-1", slug: "x", name: "X", source: { store: "use-sul", collectionId: 1 }, previewMode: "mockupWithTextSummary", active: false, version: 3 } as const;
/** Model A: four lines to start, up to six, no separate fields. */
const pai: Customizer = { ...base, name: "Pai Paranaense", fields: [], lineGroup: { key: "linhas", label: "Linhas da camiseta", lineLabel: "Linha {n}", min: 1, initial: 4, max: 6, maxLength: 16, defaults: ["PAI", "PARANAENSE", "CHURRASQUEIRO", "LENDA"] } };
/** Model B: city (required), locality and caption (optional). */
const santiago: Customizer = {
  ...base, name: "Lá de Santiago", version: 2,
  fields: [
    { key: "cidade", label: "Cidade", required: true, maxLength: 30, position: 1, type: "text", placeholder: "Santiago" },
    { key: "localidade", label: "Localidade", required: false, maxLength: 30, position: 2, type: "text" },
    { key: "legenda", label: "Legenda", required: false, maxLength: 40, position: 3, type: "text", defaultValue: "" },
  ],
};

describe("model A: four lines, up to six (data, not code)", () => {
  test("given the model, when the form starts, then four lines with the model's defaults are shown", () => {
    expect(initialValues(pai)).toEqual({ fields: {}, lines: ["PAI", "PARANAENSE", "CHURRASQUEIRO", "LENDA"] });
  });

  test("given four lines, when submitted, then it is valid and the summary keeps the model's order and labels", () => {
    const r = validateSubmission(pai, { lines: ["PAI", "PARANAENSE", "CHURRASQUEIRO", "LENDA"] });
    expect(r.ok && r.summary).toEqual([{ label: "Linha 1", value: "PAI" }, { label: "Linha 2", value: "PARANAENSE" }, { label: "Linha 3", value: "CHURRASQUEIRO" }, { label: "Linha 4", value: "LENDA" }]);
  });

  test("given six lines, when submitted, then it is valid; seven is not; fewer than min is not; a blank visible line must be filled or removed", () => {
    const six = ["A", "B", "C", "D", "E", "F"];
    expect(validateSubmission(pai, { lines: six }).ok).toBe(true);
    expect(validateSubmission(pai, { lines: [...six, "G"] }).ok).toBe(false);
    expect(validateSubmission(pai, { lines: [] }).ok).toBe(false);
    const blank = validateSubmission(pai, { lines: ["PAI", "", "X"] });
    expect(!blank.ok && blank.errors).toEqual([{ key: "lines.1", message: "Linha 2: preencha ou remova a linha" }]);
    expect(validateSubmission(pai, { lines: ["PAI"] }).ok).toBe(true); // one line is within min
  });

  test("given a line over the limit, markup, control characters or a line break, when submitted, then each is refused with its own message; accents and spaces are accepted", () => {
    const r = validateSubmission(pai, { lines: ["X".repeat(17), "<b>oi</b>", "quebra\nde linha", "zero​width", "  São   Tomé  "] });
    expect(r.ok).toBe(false);
    const keys = !r.ok ? r.errors.map((e) => e.key) : [];
    expect(keys).toEqual(["lines.0", "lines.1", "lines.2", "lines.3"]);
    const ok = validateSubmission(pai, { lines: ["  São   Tomé  ", "AÇAÍ", "ÁGUA PÉ-DE-MOLE"] });
    expect(ok.ok && ok.values.lines).toEqual(["São Tomé", "AÇAÍ", "ÁGUA PÉ-DE-MOLE"]);
    expect(normalizeValue("é")).toBe("é"); // NFC
  });

  test("given labels in the model, when the line label template changes, then the summary follows the model (no hard-coded words)", () => {
    const other = { ...pai, lineGroup: { ...pai.lineGroup!, lineLabel: "Texto nº {n}" } };
    expect(lineLabelOf(other, 1)).toBe("Texto nº 2");
  });
});

describe("model B: city, locality and caption", () => {
  test("given only the required city, when submitted, then it is valid without locality or caption and the summary lists only what was filled", () => {
    const r = validateSubmission(santiago, { fields: { cidade: "Santiago" } });
    expect(r.ok && r.summary).toEqual([{ label: "Cidade", value: "Santiago" }]);
  });

  test("given a missing city, when submitted, then only the city is reported; unknown keys and non-text values are refused (whitelist)", () => {
    const r = validateSubmission(santiago, { fields: { localidade: "Centro" } });
    expect(!r.ok && r.errors.map((e) => e.key)).toEqual(["cidade"]);
    const strange = validateSubmission(santiago, { fields: { cidade: "X", cpf: "123", legenda: 7 } });
    expect(!strange.ok && strange.errors.map((e) => e.key).sort()).toEqual(["cpf", "legenda"]);
  });

  test("given a city change, when submitted with all three, then the values follow the fields in their configured order, and a locality outside any catalog is accepted", () => {
    const r = validateSubmission(santiago, { fields: { legenda: "Nunca esqueça", cidade: "São Borja", localidade: "Rincão dos Padres" } });
    expect(r.ok && r.summary.map((s) => s.label)).toEqual(["Cidade", "Localidade", "Legenda"]);
  });
});

describe("the snapshot freezes labels and version with the request", () => {
  test("given a request made with version 2, when the model is edited later, then the stored request still reads with the old labels and values", () => {
    const snap = snapshotOf(santiago);
    const r = validateSubmission(santiago, { fields: { cidade: "Santiago", legenda: "Meu lugar" } });
    if (!r.ok) throw new Error("invalid");
    const edited: Customizer = { ...santiago, version: 3, fields: santiago.fields.map((f) => ({ ...f, label: `${f.label} (novo)` })) };
    expect(snapshotOf(edited).version).toBe(3);
    expect(summaryOf(snap, r.values)).toEqual([{ label: "Cidade", value: "Santiago" }, { label: "Legenda", value: "Meu lugar" }]);
    expect(snap.version).toBe(2);
  });
});

/** Model C ("Seu bairro"): a city picked from the list and a neighbourhood typed by hand; a plain request, no art. */
const bairro: Customizer = {
  ...base, id: "cz-bairro", slug: "seu-bairro", name: "Seu bairro", version: 1, active: true, pageMockup: { assetId: "img", alt: "Camiseta", decorative: false },
  fields: [
    { key: "cidade", label: "Cidade", required: true, maxLength: 60, position: 1, type: "city" },
    { key: "bairro", label: "Bairro", required: true, maxLength: 60, position: 2, type: "text", placeholder: "Scharlau" },
  ],
};
const IBGE = new Set(["São Leopoldo/RS", "Nova Esperança do Sul/RS"]);
const cityExists = (v: string) => IBGE.has(v);

describe("model C: a city from the list and a neighbourhood", () => {
  test("given a city of the list and a neighbourhood, when submitted, then it is valid, the answer stays \"Nome/UF\" and the summary reads \"Nome (UF)\"", () => {
    const r = validateSubmission(bairro, { fields: { cidade: "São Leopoldo/RS", bairro: "  Scharlau " } }, { cityExists });
    expect(r.ok && r.values.fields).toEqual({ cidade: "São Leopoldo/RS", bairro: "Scharlau" });
    expect(r.ok && r.summary).toEqual([{ label: "Cidade", value: "São Leopoldo (RS)" }, { label: "Bairro", value: "Scharlau" }]);
  });

  test("given a city typed without picking, a state that does not exist or a name the list does not have, when submitted, then only the city is refused, with the same sentence", () => {
    for (const cidade of ["São Leopoldo", "São Leopoldo/XX", "Cidade Inventada/RS", "São Leopoldo/rs", "<b>/RS"]) {
      const r = validateSubmission(bairro, { fields: { cidade, bairro: "Scharlau" } }, { cityExists });
      expect(!r.ok && r.errors).toEqual([{ key: "cidade", message: "Cidade: escolha a cidade na lista" }]);
    }
  });

  test("given no server list (the browser), when submitted, then only the shape is checked; the server's list is the one that decides", () => {
    expect(validateSubmission(bairro, { fields: { cidade: "Cidade Inventada/RS", bairro: "X" } }).ok).toBe(true);
    expect(validateSubmission(bairro, { fields: { cidade: "Cidade Inventada/RS", bairro: "X" } }, { cityExists }).ok).toBe(false);
  });

  test("given an empty required city or neighbourhood, when submitted, then each says to fill it; an optional city may stay empty", () => {
    const r = validateSubmission(bairro, { fields: {} }, { cityExists });
    expect(!r.ok && r.errors).toEqual([{ key: "cidade", message: "Cidade: preencha este campo" }, { key: "bairro", message: "Bairro: preencha este campo" }]);
    const optional: Customizer = { ...bairro, fields: bairro.fields.map((f) => (f.key === "cidade" ? { ...f, required: false } : f)) };
    expect(validateSubmission(optional, { fields: { bairro: "Centro" } }, { cityExists }).ok).toBe(true);
  });

  test("given the neighbourhood with markup or too long, when submitted, then it is refused like any text field", () => {
    const r = validateSubmission(bairro, { fields: { cidade: "São Leopoldo/RS", bairro: "<script>" } }, { cityExists });
    expect(!r.ok && r.errors.map((e) => e.key)).toEqual(["bairro"]);
    expect(validateSubmission(bairro, { fields: { cidade: "São Leopoldo/RS", bairro: "x".repeat(61) } }, { cityExists }).ok).toBe(false);
  });

  test("given a stored request, when read later, then the snapshot's field types make the city read \"Nome (UF)\" and an older text-only snapshot is read as typed", () => {
    const r = validateSubmission(bairro, { fields: { cidade: "Nova Esperança do Sul/RS", bairro: "Centro" } }, { cityExists });
    if (!r.ok) throw new Error("invalid");
    expect(summaryOf(snapshotOf(bairro), r.values)).toEqual([{ label: "Cidade", value: "Nova Esperança do Sul (RS)" }, { label: "Bairro", value: "Centro" }]);
    const old = { ...snapshotOf(bairro), fields: bairro.fields.map((f) => ({ ...f, type: "text" as const })) };
    expect(summaryOf(old, r.values)[0]).toEqual({ label: "Cidade", value: "Nova Esperança do Sul/RS" });
  });

  test("given the model in the document, when validated, then a city field is accepted (without a default) and an unknown type is not", () => {
    expect(validateCustomizer(bairro, "sul").ok).toBe(true);
    expect(validateCustomizer({ ...bairro, fields: [{ ...bairro.fields[0], type: "number" as never }] }, "sul").ok).toBe(false);
    expect(validateCustomizer({ ...bairro, fields: [{ ...bairro.fields[0], defaultValue: "São Leopoldo/RS" }] }, "sul").ok).toBe(false);
  });
});
