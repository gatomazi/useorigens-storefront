import { BRAZIL_UFS, parseCityValue } from "../geo/brazil-cities";
import { BUILTIN_FONTS, type PrintProject, type SlotChoice, type TextLayer, type TextSlot } from "../print-studio/model";
import { pdfFontCharacterError } from "../print-studio/pdf-fonts";
import { fontOptionWeight } from "../print-studio/font-options";
import { normalizeValue, problemWith, type FieldError } from "./validate";

export type ArtworkEdit = { id: string; text: string; fontId: string; color: string; weight?: number };
export type RequestArtwork = {
  templateId: string;
  templateName: string;
  layers: (ArtworkEdit & { name: string; fontName: string })[];
  /** Present when the base has slots: the customer's answers, from which `layers` were built. */
  fields?: { id: string; label: string; value: string; /** How a pick-one answer reads ("Laranja" for "#d46a3a"); the team and the customer never read the code. */ display?: string; /** A pick-one answer: the text field it belongs to. */ for?: string }[];
  /** On a page with several arts or versions: the one picked ("Eu vim pela ceia · Infantil"). */
  choice?: string;
};
/**
 * `input: "choice"` is a pick-one answer (a line's colour): `options` are its answers, `example` the one it starts on and `for` the text field it
 * belongs to. `optional` fields may stay empty (the lines of a shirt after the first).
 */
export type ArtworkField = { id: string; label: string; maxLength: number; example: string; input?: TextSlot["input"] | "choice"; optional?: boolean; options?: { value: string; label: string }[]; for?: string; /** What a pick-one answer does: a colour of the line, or a word of the text. */ pick?: SlotChoice["target"] };
export type ArtworkInput = { layers?: unknown; fields?: unknown };

/** A layer the customer answers a question for: a text with a slot, or a map (its slot is the city; it has no font or colour). */
type SlotLayer = { id: string; name: string; fontId: string; color: string; slot: TextSlot; map: boolean };
const slotLayers = (project: PrintProject): SlotLayer[] => project.layers.flatMap((l): SlotLayer[] => {
  if (!l.visible) return [];
  if (l.kind === "text" && l.slot) return [{ id: l.id, name: l.name, fontId: l.fontId, color: l.color, slot: l.slot, map: false }];
  if (l.kind === "image" && l.map) return [{ id: l.id, name: l.name, fontId: "", color: "", slot: l.map.slot, map: true }];
  return [];
});
/**
 * One question per slot field, in layer order, each followed by its pick-one field when the slot has one (`linha1, cor1, linha2, cor2`). A base
 * with slots locks every other text, font and colour: the customer's only colour is the one a slot offers.
 */
export function artworkFields(project: PrintProject): ArtworkField[] {
  const out: ArtworkField[] = [];
  for (const { slot } of slotLayers(project)) {
    const pick = slot.choice;
    const asked = pick && !out.some((f) => f.id === pick.field) ? { id: pick.field, label: pick.label, maxLength: 12, example: pick.default, input: "choice" as const, options: pick.options, for: slot.field, pick: pick.target } : null;
    // A word of the text ("LÁ DE …") is asked before the text it opens; a colour comes after the line it paints.
    if (asked && asked.pick === "text") out.push(asked);
    if (!out.some((f) => f.id === slot.field)) out.push({ id: slot.field, label: slot.label, maxLength: slot.maxLength, example: slot.example, ...(slot.input ? { input: slot.input } : {}), ...(slot.optional ? { optional: true } : {}) });
    if (asked && asked.pick === "color") out.push(asked);
  }
  return out;
}
export const editableTexts = (project: PrintProject): TextLayer[] => slotLayers(project).length ? [] : project.layers.filter((l): l is TextLayer => l.visible && l.kind === "text");
export const artworkFonts = (project: PrintProject) => [...BUILTIN_FONTS, ...project.fonts];
export const initialArtworkEdits = (project: PrintProject): ArtworkEdit[] => editableTexts(project).map(({ id, text, fontId, color }) => ({ id, text, fontId, color }));
const normalizeArtworkText = (text: string) => text.split(/\r?\n/).map(normalizeValue).join("\n").trim();
/** The examples of a base, except an optional line: those start empty (a line that is not there draws nothing). */
export const initialFieldValues = (project: PrintProject): Record<string, string> => Object.fromEntries(artworkFields(project).map((f) => [f.id, f.optional ? "" : f.example]));

// Latin-1 letters only: every font offered for a slot is checked to cover them when the base is prepared.
const NAME = /^[A-Za-zÀ-ÖØ-öø-ÿ]+(?:[ '’.-]+[A-Za-zÀ-ÖØ-öø-ÿ]+)*\.?$/;
const PARTICLES = new Set(["da", "das", "de", "di", "do", "dos", "du", "e", "van", "von"]);
function applyCase(value: string, textCase: TextSlot["textCase"]) {
  if (textCase === "upper") return value.toLocaleUpperCase("pt-BR");
  if (textCase === "none") return value;
  return value.toLocaleLowerCase("pt-BR").replace(/[A-Za-zÀ-ÖØ-öø-ÿ]+/g, (word, at: number) => at > 0 && PARTICLES.has(word) ? word : word[0].toLocaleUpperCase("pt-BR") + word.slice(1));
}

// A line of a stacked text: letters, digits and the marks a line takes. The Latin-1 letters stop at þ: "ÿ" is no Portuguese letter and one of the fonts
// has no "Ÿ" to draw it with.
const LINE = /^[A-Za-zÀ-ÖØ-öø-þ0-9][A-Za-zÀ-ÖØ-öø-þ0-9 '’.,!?&-]*$/;

const PARTICLE_START = /^d[ao]s?\s+/i; // da, das, do, dos: "de", "di" e "du" fazem parte de sobrenomes como De Lucca e Di Napoli

/**
 * A plate as it is typed: 3 letters, then 4 digits, the hyphen put in after the letters. A digit where a letter goes (or a letter where a digit
 * goes) is dropped, so "1TO2M3" becomes "TOM-3" and the field never holds the wrong kind of character.
 */
export function typedPlate(raw: string): string {
  let letters = "";
  let digits = "";
  for (const ch of raw.toUpperCase()) {
    if (letters.length < 3 && /[A-Z]/.test(ch)) letters += ch;
    else if (letters.length === 3 && digits.length < 4 && /\d/.test(ch)) digits += ch;
  }
  return digits || raw.includes("-") && letters.length === 3 ? `${letters}-${digits}` : letters;
}

/** "tom 1996", "TOM1996" or "tom-1996" → "TOM-1996"; null when it is not 3 letters and 4 digits (the old grey plate). */
export function plateValue(raw: string): string | null {
  const m = /^([A-Z]{3})(\d{4})$/.exec(raw.toUpperCase().replace(/[^A-Z0-9]/g, ""));
  return m ? `${m[1]}-${m[2]}` : null;
}

/**
 * What a slot prints for an answer. Where the art already says "dos", an answer typed as "dos Santos" or "da Silva" drops its own leading
 * particle; a city ("Nome/UF") prints as "UF - Nome"; a plate as "ABC-1234". An answer of the wrong shape prints nothing.
 */
function slotValue(slot: TextSlot, raw: string) {
  const value = normalizeValue(raw);
  if (slot.input === "city") {
    const city = parseCityValue(value);
    return city ? `${city.uf} - ${city.name}` : "";
  }
  // An unfinished plate shows as typed ("ABC-12"), so the preview follows the customer; only a full one is accepted.
  if (slot.input === "plate") return plateValue(value) ?? typedPlate(value);
  return slot.dropParticle ? value.replace(PARTICLE_START, "") : value;
}

/**
 * One answer brought from outside the field (an example of the live banner, or what was typed there and carried to the model's page), made to
 * fit the field as if typed into it: a plate to "ABC-1234", a city to a valid "Nome/UF", a name trimmed and within its length. Null: it does not fit.
 * The server still checks the city against IBGE's list when the product is made.
 */
export function fieldAnswer(field: Pick<ArtworkField, "input" | "maxLength">, raw: string): string | null {
  const value = normalizeValue(raw);
  if (!value) return null;
  if (field.input === "plate") return plateValue(value);
  if (field.input === "city") return parseCityValue(value) ? value : null;
  if (field.input === "line") return [...value].length <= field.maxLength && !problemWith(value, field.maxLength) && LINE.test(value) ? value : null;
  return [...value].length <= field.maxLength && !problemWith(value, field.maxLength) && NAME.test(value) ? value : null;
}

/** How an answer reads to the customer and the team: a city as "Santa Terezinha de Itaipu (PR)"; anything else as typed. */
export function fieldDisplay(field: Pick<ArtworkField, "input" | "options" | "pick">, value: string): string {
  const city = field.input === "city" ? parseCityValue(value) : null;
  if (field.input === "choice") return field.options?.find((o) => o.value === (field.pick === "text" ? value.toUpperCase() : value.toLowerCase()))?.label ?? "";
  return city ? `${city.name} (${city.uf})` : normalizeValue(value);
}
/**
 * Every answer of a base, in field order ("TOM-1996 · Santa Terezinha de Itaipu (PR)"; a single surname reads "Silva"). A line's pick-one answer
 * follows its text in brackets ("PAI, (Laranja) · GAÚCHO (Dourado)"); a line left empty is left out.
 */
export function fieldsSummary(base: PrintProject, values: Record<string, string>): string {
  const fields = artworkFields(base);
  return fields.filter((f) => f.input !== "choice").map((f) => {
    const text = fieldDisplay(f, values[f.id] ?? "");
    const pick = fields.find((o) => o.for === f.id);
    if (!text || !pick) return text;
    const answer = fieldDisplay(pick, values[pick.id] ?? pick.example);
    return pick.pick === "text" ? `${answer} ${text}` : `${text} (${answer})`;
  }).filter(Boolean).join(" · ");
}

const SURNAME_HINT = "Escreva como é: “Silva”, “dos Santos”, “Costa e Silva”. Maiúsculas e minúsculas se ajustam ao estilo da estampa.";
/**
 * The page's words around a base's fields. A base of free names (the surname bases) keeps the surname wording; a base with a city or a plate
 * speaks of the print in general.
 */
export function fieldsCopy(base: PrintProject) {
  const fields = artworkFields(base);
  const surname = fields.every((f) => !f.input);
  const lines = fields.some((f) => f.input === "line") && !fields.some((f) => f.input === "city");
  if (lines) return {
    legend: "Escreva as linhas da estampa",
    exampleCta: "É só um exemplo. Escreva as suas linhas",
    check: "Conferi as linhas e as cores",
    intro: (buying: boolean) => buying ? "Escreva as linhas, escolha a cor de cada uma e compre na hora, na loja Use Origens." : "Escreva as linhas e escolha a cor de cada uma. A gente prepara e fala com você pelo WhatsApp ou e-mail.",
  };
  return {
    legend: surname ? "Escreva o sobrenome" : "Personalize a estampa",
    exampleCta: surname ? "É só um exemplo. Escreva o seu sobrenome" : "É só um exemplo. Coloque os seus dados",
    check: surname ? "Conferi a escrita do sobrenome" : "Conferi o que vai na estampa",
    intro: (buying: boolean) => surname
      ? buying ? "Monte a estampa com o sobrenome da sua família e compre na hora, na loja Use Origens." : "Monte a estampa com o sobrenome da sua família. A gente prepara e fala com você pelo WhatsApp ou e-mail."
      : buying ? "Monte a estampa com os seus dados e compre na hora, na loja Use Origens." : "Monte a estampa com os seus dados. A gente prepara e fala com você pelo WhatsApp ou e-mail.",
  };
}
/** What the page says under a preview that is only an illustration (a map layer or a silent question: the final art is made by the team after the order); null for an art that is the real thing. */
export const previewNotice = (project: PrintProject): string | null =>
  project.layers.some((l) => l.visible && (l.kind === "image" ? l.map : l.slot?.silent)) ? "Esta é só uma prévia para você visualizar. A arte final é criada pela nossa equipe depois do pedido." : null;

/** How to fill a field, behind its "i". */
export function fieldHint(field: Pick<ArtworkField, "input" | "pick">): string {
  if (field.input === "line") return "Escreva em poucas palavras. Pode usar letras, números e , . ' - & ! ? A estampa põe em maiúsculas.";
  if (field.input === "choice") return field.pick === "text" ? "Escolha a palavra que combina com o nome." : "Escolha a cor desta linha. A fonte e o tamanho já vêm prontos.";
  if (field.input === "city") return "Escolha o estado e comece a digitar o nome da cidade. Toque na cidade certa na lista.";
  if (field.input === "plate") return "3 letras e 4 números, como numa placa antiga: por exemplo, as suas iniciais e o ano em que você nasceu.";
  return SURNAME_HINT;
}
/** What a field always shows under it (not behind the "i"): the plate's shape. */
export function fieldNote(field: Pick<ArtworkField, "input">): string | null {
  if (field.input === "plate") return "3 letras e 4 números";
  return null;
}
/** Words, with particles kept with the next word ("dos Santos"), split into at most `maxLines` lines of balanced length. */
function breakLines(text: string, maxLines: number) {
  const groups: string[] = [];
  for (const word of text.split(" ")) {
    const last = groups.at(-1);
    if (last !== undefined && PARTICLES.has(last.toLocaleLowerCase("pt-BR").split(" ").at(-1)!)) groups[groups.length - 1] = `${last} ${word}`;
    else groups.push(word);
  }
  if (maxLines < 2 || groups.length < 2) return text;
  if (maxLines === 2 || groups.length === 2) {
    let best = 1;
    for (let i = 1; i < groups.length; i++) {
      const width = (k: number) => Math.max(groups.slice(0, k).join(" ").length, groups.slice(k).join(" ").length);
      if (width(i) < width(best)) best = i;
    }
    return `${groups.slice(0, best).join(" ")}\n${groups.slice(best).join(" ")}`;
  }
  return [groups.slice(0, Math.ceil(groups.length / 3)), groups.slice(Math.ceil(groups.length / 3), Math.ceil(groups.length * 2 / 3)), groups.slice(Math.ceil(groups.length * 2 / 3))].map((g) => g.join(" ")).filter(Boolean).join("\n");
}

/** Where the answers keep the state a customer picked in a city question ("cidade:uf") while the city itself is not picked yet. Only the preview reads it. */
export const stateKey = (field: string) => `${field}:uf`;
/**
 * The answers' view of a city question's state for the preview: the picked state, else the one of the picked city, else none ("").
 * Returns the `stateKey` entry of each city question of `fields`, to add to the answers `fieldEdits` reads.
 */
export const stateAnswers = (fields: readonly Pick<ArtworkField, "id" | "input">[], answers: Record<string, string>): Record<string, string> =>
  Object.fromEntries(fields.filter((f) => f.input === "city").map((f) => [stateKey(f.id), answers[stateKey(f.id)] || parseCityValue(normalizeValue(answers[f.id] ?? ""))?.uf || ""]));
/**
 * What a map layer is answered with: the city ("Nome/UF") when it is picked, "/UF" when only the state is, "" when neither. A browser sends the state
 * key always (empty: nothing picked, even if the preview would fill in an example city); a saved request has only the city.
 */
function mapAnswer(field: string, values: Record<string, string>): string {
  const city = normalizeValue(values[field] ?? "");
  const picked = parseCityValue(city);
  const state = values[stateKey(field)];
  if (state === undefined) return picked ? city : "";
  if (picked?.uf === state) return city;
  return BRAZIL_UFS.includes(state) ? `/${state}` : "";
}

/** The slot layers' texts for these answers, as edits on the base's own font and colour. */
export function fieldEdits(base: PrintProject, values: Record<string, string>): ArtworkEdit[] {
  return slotLayers(base).map(({ id, fontId, color, slot, map }) => {
    // A map takes the city as the customer's answer ("Nome/UF"), not the way a print writes it ("UF - NOME"), or just the state ("/UF") once that is picked.
    if (map) return { id, fontId, color, text: mapAnswer(slot.field, values) };
    // A silent question (the city of a "Seu bairro" shirt) is answered and kept with the request, and prints nothing.
    if (slot.silent) return { id, fontId, color, text: "" };
    const value = breakLines(applyCase(slotValue(slot, values[slot.field] ?? ""), slot.textCase), slot.maxLines ?? 1);
    const choice = slot.choice;
    const picked = choice ? pickedOption(choice, values[choice.field]) : undefined;
    const text = slot.template.replace(`{${slot.field}}`, value);
    return { id, fontId, color: choice?.target === "color" ? picked! : color, text: choice?.target === "text" ? text.replace(`{${choice.field}}`, picked!) : text };
  });
}
/** The option an answer picks from a slot's options; anything else (or nothing yet) is the option the slot starts on. */
const pickedOption = (choice: SlotChoice, raw: string | undefined) => {
  const value = choice.target === "color" ? (raw ?? "").trim().toLowerCase() : (raw ?? "").trim().toUpperCase();
  return choice.options.some((o) => o.value === value) ? value : choice.default;
};

/** `cityExists`: the server's check of a city answer against IBGE's list (brazil-cities-server); the browser checks only its shape. */
export type ArtworkChecks = { cityExists?: (value: string) => boolean };

export function validateArtworkFields(base: PrintProject, templateId: string, input: unknown, checks: ArtworkChecks = {}): { ok: true; artwork: RequestArtwork } | { ok: false; errors: FieldError[] } {
  const fields = artworkFields(base);
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, errors: [{ key: "artwork", message: "A personalização da arte é inválida." }] };
  const raw = input as Record<string, unknown>;
  const values: Record<string, string> = {};
  const errors: FieldError[] = [];
  for (const field of fields) {
    let value = typeof raw[field.id] === "string" ? normalizeValue(raw[field.id] as string) : "";
    const problem = problemWith(value, field.maxLength);
    const key = `artwork.${field.id}`;
    if (field.input === "choice") {
      // A pick-one answer must be one of the base's own options; left out, it is the one the base starts on.
      const picked = field.pick === "text" ? value.toUpperCase() : value.toLowerCase();
      if (!picked) values[field.id] = field.example;
      else if (field.options?.some((o) => o.value === picked)) values[field.id] = picked;
      else errors.push({ key, message: field.pick === "text" ? `${field.label}: escolha uma das opções da lista` : `${field.label}: escolha uma das cores da lista` });
      continue;
    }
    if (!value && field.optional) { values[field.id] = ""; continue; }
    if (!value) errors.push({ key, message: field.input === "city" ? `${field.label}: escolha a cidade na lista` : field.input === "plate" ? `${field.label}: escreva as letras e os números` : field.input === "line" ? `${field.label}: escreva o texto da linha` : `${field.label}: escreva o ${field.label.toLowerCase()}` });
    else if (problem) errors.push({ key, message: `${field.label}: ${problem}` });
    else if (field.input === "plate") {
      const plate = plateValue(value);
      if (plate) value = plate;
      else errors.push({ key, message: `${field.label}: use 3 letras e 4 números, como ABC-1234` });
    } else if (field.input === "city") {
      if (!parseCityValue(value) || (checks.cityExists && !checks.cityExists(value))) errors.push({ key, message: `${field.label}: escolha a cidade na lista` });
    } else if (field.input === "line") {
      if (!LINE.test(value)) errors.push({ key, message: `${field.label}: use só letras, números, espaço e , . ' - & ! ?` });
    } else if (!NAME.test(value)) errors.push({ key, message: `${field.label}: use só letras, espaço, hífen ou apóstrofo` });
    else if (slotLayers(base).some(({ slot }) => slot.field === field.id && !slotValue(slot, value))) errors.push({ key: `artwork.${field.id}`, message: `${field.label}: escreva o sobrenome depois de “${value}”` });
    values[field.id] = value;
  }
  // Optional lines are filled from the top: a line after an empty one would leave a hole in the stack.
  const texts = fields.filter((f) => f.input !== "choice");
  for (let i = 1; i < texts.length; i++) {
    const [before, here] = [texts[i - 1], texts[i]];
    if (before.optional && here.optional && !values[before.id] && values[here.id]) errors.push({ key: `artwork.${before.id}`, message: `Preencha a ${before.label.toLowerCase()} antes da ${here.label.toLowerCase()}` });
  }
  if (errors.length) return { ok: false, errors };
  const fonts = artworkFonts(base);
  const layers = fieldEdits(base, values).map((edit) => {
    const layer = slotLayers(base).find((l) => l.id === edit.id)!;
    return { ...edit, name: layer.name, fontName: fonts.find((f) => f.id === edit.fontId)?.name ?? edit.fontId };
  });
  return { ok: true, artwork: { templateId, templateName: base.name, layers, fields: fields.map((f) => ({ id: f.id, label: f.label, value: values[f.id], ...(f.input === "choice" ? { display: fieldDisplay(f, values[f.id]), ...(f.for ? { for: f.for } : {}) } : {}) })) } };
}

/** The storefront sends `fields` for a base with slots and `layers` for a free text base; the base decides which one is accepted. */
export function validateArtworkInput(base: PrintProject, templateId: string, input: ArtworkInput, checks: ArtworkChecks = {}) {
  return artworkFields(base).length ? validateArtworkFields(base, templateId, input.fields, checks) : validateArtwork(base, templateId, input.layers);
}

/** Only the visible composition and fonts explicitly included in this base may reach a customer. */
export function publicArtworkBase(project: PrintProject): PrintProject {
  return { ...project, reference: null, layers: project.layers.filter((l) => l.visible) };
}

/** Rebuild from the immutable base; positions, images, dimensions and font files never come from the browser. */
export function composeArtwork(base: PrintProject, edits: readonly ArtworkEdit[]): PrintProject {
  const byId = new Map(edits.map((edit) => [edit.id, edit]));
  return {
    ...publicArtworkBase(base),
    // A newly chosen variation freezes its real weight; older requests keep their original fallback.
    fonts: base.fonts.map((font) => {
      const edit = edits.find((e) => e.fontId === font.id && e.weight !== undefined);
      return font.weight === undefined && edit ? { ...font, weight: edit.weight } : font;
    }),
    layers: base.layers.filter((l) => l.visible).map((layer) => {
      if (layer.kind === "image") { const edit = layer.map ? byId.get(layer.id) : undefined; return edit && layer.map ? { ...layer, map: { ...layer.map, city: edit.text } } : layer; }
      if (layer.kind !== "text") return layer;
      const edit = byId.get(layer.id);
      const font = base.fonts.find((f) => f.id === edit?.fontId);
      return { ...layer, ...(edit ? { text: normalizeArtworkText(edit.text), fontId: edit.fontId, color: edit.color.toLowerCase(), weight: font?.weight ?? edit.weight ?? layer.weight } : {}), ...(layer.boxWidth ? {} : { maxWidth: Math.min(layer.maxWidth ?? base.width, Math.max(1, base.width - layer.x - Math.max(0, Math.min(layer.x, 100)))) }) };
    }),
  };
}

export function validateArtwork(base: PrintProject, templateId: string, input: unknown): { ok: true; artwork: RequestArtwork } | { ok: false; errors: FieldError[] } {
  const texts = editableTexts(base);
  const invalid = (message: string) => ({ ok: false as const, errors: [{ key: "artwork", message }] });
  if (!texts.length) return invalid("Esta base não tem textos editáveis. Escolha outra base.");
  if (!Array.isArray(input) || input.length !== texts.length) return invalid("Confira todos os textos da sua arte.");
  const fonts = artworkFonts(base);
  const layers: RequestArtwork["layers"] = [];
  const errors: FieldError[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid("A personalização da arte é inválida.");
    const edit = raw as Record<string, unknown>;
    const layer = texts.find((l) => l.id === edit.id);
    if (!layer || seen.has(layer.id)) return invalid("A arte contém um texto desconhecido ou repetido.");
    seen.add(layer.id);
    const key = `artwork.${layer.id}`;
    if (typeof edit.text !== "string" || typeof edit.fontId !== "string" || typeof edit.color !== "string") return invalid("Confira os textos, fontes e cores da arte.");
    const text = normalizeArtworkText(edit.text);
    const problem = problemWith(text.replaceAll("\n", " "), 200);
    const maxLines = Math.max(1, layer.text.split("\n").length);
    const font = fonts.find((f) => f.id === edit.fontId);
    if (!text || problem) errors.push({ key, message: `${layer.name}: ${problem ?? "escreva o texto"}` });
    else if (text.split("\n").length > maxLines) errors.push({ key, message: `${layer.name}: use até ${maxLines} linha(s), como na base.` });
    else if (!font) errors.push({ key, message: `${layer.name}: escolha uma fonte desta base.` });
    else if (!/^#[\da-f]{6}$/i.test(edit.color)) errors.push({ key, message: `${layer.name}: escolha uma cor válida.` });
    else {
      const fontProblem = pdfFontCharacterError(edit.fontId, text);
      if (fontProblem) errors.push({ key, message: fontProblem });
      const weight = edit.weight === undefined ? undefined : fontOptionWeight(font);
      layers.push({ id: layer.id, name: layer.name, text, fontId: edit.fontId, fontName: font.name, color: edit.color.toLowerCase(), ...(weight === undefined ? {} : { weight }) });
    }
  }
  layers.sort((a, b) => texts.findIndex((l) => l.id === a.id) - texts.findIndex((l) => l.id === b.id));
  return errors.length ? { ok: false, errors } : { ok: true, artwork: { templateId, templateName: base.name, layers } };
}
