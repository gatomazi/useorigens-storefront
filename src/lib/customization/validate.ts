/**
 * Validation and summary of a customer's personalization input against a model (`Customizer`). Pure and shared: the browser form uses it for
 * the live summary and inline errors, and the server runs the SAME function again on submit (the browser is never trusted). Everything a model
 * defines (labels, limits, required, the repeatable line group) is DATA: nothing here knows about "PAI" or a city.
 */
import { parseCityValue } from "../geo/brazil-cities";
import { isUmaPencaSource, type Customizer } from "../site-config/schema";
import type { RequestArtwork } from "./artwork";

export type FieldError = { key: string; message: string };
export type SummaryLine = { label: string; value: string };
/** `moreArtwork`: the other arts of a family order on a studio page, sharing the answers of `artwork` (same surname, other art or version). */
export type Values = { fields: Record<string, string>; lines: string[]; artwork?: RequestArtwork; moreArtwork?: RequestArtwork[] };
export type SubmissionResult = { ok: true; values: Values; summary: SummaryLine[] } | { ok: false; errors: FieldError[] };

/** The line-group key is reserved in error reports: `lines.<index>`. */
export const lineErrorKey = (i: number) => `lines.${i}`;

/** Unicode-normalised, single-spaced, trimmed. Accents and spaces are kept; nothing is upper-cased (the model decides the print style). */
export function normalizeValue(raw: string): string {
  return raw.normalize("NFC").replace(/[ \t]+/g, " ").trim();
}

const CONTROL = /[\p{C}\u2028\u2029]/u; // control, format, private-use and unassigned characters, plus line/paragraph separators
const MARKUP = /[<>]/;

/** Why a single value is not acceptable, or null. */
export function problemWith(value: string, maxLength: number): string | null {
  if (CONTROL.test(value)) return "use só letras, números, espaços e pontuação comum (sem quebras de linha nem caracteres invisíveis)";
  if (MARKUP.test(value)) return "os sinais < e > não são aceitos";
  if ([...value].length > maxLength) return `no máximo ${maxLength} caracteres`;
  return null;
}

export const lineLabelOf = (m: Customizer, i: number): string => (m.lineGroup ? m.lineGroup.lineLabel.replace("{n}", String(i + 1)) : "");

/** What the form starts with: every field's default and the initial number of lines (with their defaults). */
export function initialValues(m: Customizer): Values {
  const fields: Record<string, string> = {};
  for (const f of m.fields) fields[f.key] = f.defaultValue ?? "";
  const g = m.lineGroup;
  return { fields, lines: g ? Array.from({ length: g.initial }, (_, i) => g.defaults?.[i] ?? "") : [] };
}

export const orderedFields = (m: Customizer) => [...m.fields].sort((a, b) => a.position - b.position);

/** How an answer reads to the customer and the team: a city as "Santa Terezinha de Itaipu (PR)", anything else as typed. */
export function fieldAnswerText(field: Pick<Customizer["fields"][number], "type">, value: string): string {
  const city = field.type === "city" ? parseCityValue(value) : null;
  return city ? `${city.name} (${city.uf})` : value;
}

/** `cityExists`: the server's check of a city answer against IBGE's list (brazil-cities-server); the browser checks only its shape. */
export type SubmissionChecks = { cityExists?: (value: string) => boolean };

export function validateSubmission(m: Customizer, input: { fields?: unknown; lines?: unknown }, checks: SubmissionChecks = {}): SubmissionResult {
  const errors: FieldError[] = [];
  const raw = input.fields && typeof input.fields === "object" && !Array.isArray(input.fields) ? (input.fields as Record<string, unknown>) : {};
  const known = new Set(m.fields.map((f) => f.key));
  for (const key of Object.keys(raw)) if (!known.has(key)) errors.push({ key, message: "campo desconhecido" });
  const fields: Record<string, string> = {};
  const summary: SummaryLine[] = [];
  for (const f of orderedFields(m)) {
    const v = raw[f.key];
    if (v !== undefined && typeof v !== "string") {
      errors.push({ key: f.key, message: "valor inválido" });
      continue;
    }
    const value = normalizeValue(v ?? "");
    if (value === "") {
      if (f.required) errors.push({ key: f.key, message: `${f.label}: preencha este campo` });
      fields[f.key] = "";
      continue;
    }
    fields[f.key] = value;
    if (f.type === "city") {
      // Only a city of the list counts: "Nome/UF" in shape, and (on the server) a municipality IBGE really has.
      if (!parseCityValue(value) || (checks.cityExists && !checks.cityExists(value))) errors.push({ key: f.key, message: `${f.label}: escolha a cidade na lista` });
      else summary.push({ label: f.label, value: fieldAnswerText(f, value) });
      continue;
    }
    const problem = problemWith(value, f.maxLength);
    if (problem) errors.push({ key: f.key, message: `${f.label}: ${problem}` });
    summary.push({ label: f.label, value });
  }
  const g = m.lineGroup;
  let lines: string[] = [];
  if (g) {
    const rawLines = Array.isArray(input.lines) ? input.lines : input.lines === undefined ? [] : null;
    if (rawLines === null) errors.push({ key: "lines", message: "linhas inválidas" });
    else {
      if (rawLines.length < g.min || rawLines.length > g.max) errors.push({ key: "lines", message: `${g.label}: use de ${g.min} a ${g.max} linhas` });
      lines = rawLines.slice(0, g.max).map((l, i) => {
        if (typeof l !== "string") {
          errors.push({ key: lineErrorKey(i), message: `${lineLabelOf(m, i)}: valor inválido` });
          return "";
        }
        const value = normalizeValue(l);
        if (value === "") errors.push({ key: lineErrorKey(i), message: `${lineLabelOf(m, i)}: preencha ou remova a linha` });
        else {
          const problem = problemWith(value, g.maxLength);
          if (problem) errors.push({ key: lineErrorKey(i), message: `${lineLabelOf(m, i)}: ${problem}` });
        }
        return value;
      });
      lines.forEach((value, i) => { if (value) summary.push({ label: lineLabelOf(m, i), value }); });
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, values: { fields, lines }, summary };
}

/** The model as it was when a request was made: labels and limits are frozen with the request, later edits of the model never change it. */
export type ModelSnapshot = {
  id: string;
  slug: string;
  name: string;
  version: number;
  fields: Customizer["fields"];
  lineGroup?: Customizer["lineGroup"];
  /** Set only for an Uma Penca model ("Crie a sua" caneca/ecobag): the product link must then be an Uma Penca page. Absent = INK, as every older request. */
  store?: "umapenca";
};
export const snapshotOf = (m: Customizer): ModelSnapshot => ({ id: m.id, slug: m.slug, name: m.name, version: m.version, fields: structuredClone(m.fields), ...(m.lineGroup ? { lineGroup: structuredClone(m.lineGroup) } : {}), ...(isUmaPencaSource(m.source) ? { store: "umapenca" as const } : {}) });

/** The answers worth showing: a field with a value, and a pick-one answer (a colour) only when the line it belongs to has text. */
const answeredFields = (artwork: RequestArtwork) => (artwork.fields ?? []).filter((f) => f.value && !(f.for && !artwork.fields?.find((o) => o.id === f.for)?.value));

/**
 * What a request's art says in words: each answer of a base with fields (a pick-one answer by its name, an empty optional line left out), then the
 * text each layer prints. `suffix` numbers the art on a family order.
 */
export function artworkAnswerLines(artwork: RequestArtwork, suffix = ""): SummaryLine[] {
  return [
    ...answeredFields(artwork).map((f) => ({ label: f.label, value: f.display ?? f.value })),
    ...printedTexts(artwork).map((l) => ({ label: `Texto na arte${suffix}`, value: l.text })),
  ];
}
/** The texts the art prints, except for stacked lines (they carry a pick-one answer): there each line is already listed by its own field. */
const printedTexts = (artwork: RequestArtwork) => (artwork.fields?.some((f) => f.for) ? [] : artwork.layers.filter((l) => l.text && l.fontId));

/** The summary of stored values against the frozen snapshot (labels come from the snapshot, never from the current model). */
export function summaryOf(snapshot: ModelSnapshot, values: Values): SummaryLine[] {
  const out: SummaryLine[] = [];
  for (const f of [...snapshot.fields].sort((a, b) => a.position - b.position)) if (values.fields[f.key]) out.push({ label: f.label, value: fieldAnswerText(f, values.fields[f.key]) });
  const g = snapshot.lineGroup;
  if (g) values.lines.forEach((value, i) => { if (value) out.push({ label: g.lineLabel.replace("{n}", String(i + 1)), value }); });
  if (values.artwork) {
    const all = [values.artwork, ...(values.moreArtwork ?? [])];
    const n = (i: number) => (all.length > 1 ? ` ${i + 1}` : "");
    all.forEach((a, i) => {
      if (a.choice) out.push({ label: `Arte escolhida${n(i)}`, value: a.choice });
      out.push({ label: `Base da arte${n(i)}`, value: a.templateName });
    });
    if (values.artwork.fields) {
      for (const f of answeredFields(values.artwork)) out.push({ label: f.label, value: f.display ?? f.value });
      all.forEach((a, i) => { for (const l of printedTexts(a)) out.push({ label: `Texto na arte${n(i)}`, value: l.text }); });
    }
    else values.artwork.layers.forEach((l, i) => {
      const label = `${i + 1}. ${l.name}`;
      out.push({ label, value: l.text }, { label: `${label} · fonte`, value: l.fontName }, { label: `${label} · cor`, value: l.color });
    });
  }
  return out;
}
