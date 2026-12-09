/**
 * Turns the section editor's form fields into a validated patch. Pure (takes anything with `get(name)`), so every field is unit-tested
 * without a browser. Nothing from the form is trusted: each value is parsed into the closed vocabulary of the contract and the result still
 * goes through `validateSection` in `applyOp`.
 */
import { TAG_COLORS, type TagColor, isCheckpointDay, MAX_HERO_SCHEDULE, type HeroScheduleEntry, FEATURED_ROTATIONS, HERO_COLOR_KEYS, MAX_FEATURED, MAX_HERO_PINS, MAX_LIVE_EXAMPLES, MAX_CITY_STYLES, variantsOf, type HeroColors, type HeroPin, type FeaturedProductRef, type FeaturedRotation } from "../site-config/schema";
import { DEFAULT_BUY_LABEL, EDITORIAL_MODULE_KEYS, GRID_ASPECTS, GRID_COLUMNS, GRID_LABELS, MAX_GRID_TILES, MIN_GRID_TILES, MAX_ARRANGED_IDS, MAX_TILE_CTA, TILE_FORMATS, TILE_VEILS, type TileFormat, type TileVeil, MAX_BUY_LABEL, MAX_TAG_TEXT, MIN_SECTION_PRODUCTS, maxSectionProducts, OVERLAY_PRESETS, type Appearance, type Color, type CommerceStoreKey, type CollectionRef, type Destination, type Fill, type GridLayout, type GridTile, type Overlay, type ProductDisplay, type ProductTags, type Section, type Source } from "./contract";
import { REGION_SLUGS, STATE_NAMES } from "../geo/regions";
import type { Editable } from "./draft-ops";
import { postedBuyStyle } from "../site-config/cards-schema";
import { fromBrasiliaInput } from "../site-config/promotions";
import { ARTICLE_KINDS } from "../umapenca/types";
import { isProductSort } from "../catalog/product-sort";

/** The "% OFF" colour posted by the editor: a season's colour, or nothing (the region's). */
const tagColor = (v: string): TagColor | undefined => (Object.hasOwn(TAG_COLORS, v) ? (v as TagColor) : undefined);

type Fields = { get(name: string): FormDataEntryValue | null };

const str = (f: Fields, name: string): string => {
  const v = f.get(name);
  return typeof v === "string" ? v.trim() : "";
};
const num = (f: Fields, name: string, fallback: number): number => {
  const v = Number.parseFloat(str(f, name));
  return Number.isFinite(v) ? v : fallback;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** "use-sul:152188" → store + id, or null. */
export function parseCollectionRef(value: string): { store: CommerceStoreKey; collectionId: number } | null {
  const m = /^(use-sul|use-norte|use-centro):(\d{1,12})$/.exec(value);
  return m ? { store: m[1] as CommerceStoreKey, collectionId: Number(m[2]) } : null;
}

function parseFill(f: Fields): Fill {
  const kind = str(f, "fill_kind");
  if (kind === "solid") {
    const pick = str(f, "fill_color_choice");
    const color = (pick.startsWith("token:") ? pick : str(f, "fill_color")) as Color;
    return { kind: "solid", color };
  }
  if (kind === "gradient") return { kind: "gradient", from: str(f, "grad_from") as Color, to: str(f, "grad_to") as Color, angle: clamp(num(f, "grad_angle", 180), 0, 360) };
  return { kind: "none" };
}

function parseOverlay(f: Fields): Overlay {
  if (str(f, "overlay_kind") === "custom") return { color: str(f, "overlay_color") as `#${string}`, opacity: clamp(num(f, "overlay_opacity", 0.4), 0, 0.85) };
  const preset = str(f, "overlay_preset");
  return { preset: (OVERLAY_PRESETS as readonly string[]).includes(preset) ? (preset as (typeof OVERLAY_PRESETS)[number]) : "none" };
}

function parseAppearance(f: Fields, current: Appearance): Appearance {
  const decorative = f.get("img_decorative") !== null;
  const alt = decorative ? "" : str(f, "img_alt");
  const ref = (assetId: string) => (assetId ? { assetId, alt, decorative } : undefined);
  const mobile = ref(str(f, "img_mobile"));
  const desktop = ref(str(f, "img_desktop"));
  const image = mobile || desktop ? { ...(mobile ? { mobile } : {}), ...(desktop ? { desktop } : {}), ...(f.get("reuse_mobile") !== null ? { reuseMobileOnDesktop: true } : {}) } : undefined;
  return {
    fill: parseFill(f),
    image,
    focal: {
      mobile: { x: clamp(num(f, "focal_mx", current.focal.mobile.x), 0, 100), y: clamp(num(f, "focal_my", current.focal.mobile.y), 0, 100) },
      desktop: { x: clamp(num(f, "focal_dx", current.focal.desktop.x), 0, 100), y: clamp(num(f, "focal_dy", current.focal.desktop.y), 0, 100) },
    },
    overlay: parseOverlay(f),
  };
}

/** "hotpage/dia-dos-pais" → a page destination, or null. */
export function parsePageRef(value: string): Destination | null {
  const m = /^(hotpage|categoryLanding)\/([a-z0-9-]{2,60})$/.exec(value);
  return m ? { kind: "page", pageKind: m[1] as "hotpage" | "categoryLanding", slug: m[2] } : null;
}

/** A destination from the `<prefix>_kind` field and the one field of that kind (`<prefix>_collection`, `_url`, `_route`, `_page`, `_anchor`), or null. */
function parseDest(f: Fields, prefix: string): Destination | null {
  const kind = str(f, `${prefix}_kind`);
  if (kind === "ink-collection" || kind === "collection-page") {
    const ref = parseCollectionRef(str(f, `${prefix}_collection`));
    return ref ? { kind, ...ref } : null;
  }
  if (kind === "external") return { kind: "external", url: str(f, `${prefix}_url`) };
  if (kind === "route") return { kind: "route", path: str(f, `${prefix}_route`) };
  if (kind === "page") return parsePageRef(str(f, `${prefix}_page`));
  if (kind === "anchor") return { kind: "anchor", anchor: str(f, `${prefix}_anchor`) };
  if (kind === "customizer") {
    const id = str(f, `${prefix}_customizer`);
    return id ? { kind: "customizer", customizerId: id } : null;
  }
  return null;
}

function parseCta(f: Fields): Section["cta"] | undefined {
  const dest = parseDest(f, "cta");
  return dest ? { label: str(f, "cta_label") || "Ver todos", dest } : undefined;
}

/**
 * The opening's scheduled texts (`hero_sched_<i>_*`, in the editor's order): a period (from/to) with a title, a text and a button, each optional but
 * not all three. Rows without both days are skipped; malformed or overlapping ones come back as problems (the save is refused, nothing is half-read).
 */
export function parseHeroSchedule(f: Fields): { entries: HeroScheduleEntry[] | undefined; problems: string[] } {
  const entries: HeroScheduleEntry[] = [];
  const problems: string[] = [];
  const rows = clamp(Math.round(num(f, "hero_sched_count", 0)), 0, MAX_HERO_SCHEDULE);
  for (let i = 0; i < rows; i++) {
    const at = (k: string) => `hero_sched_${i}_${k}`;
    const from = str(f, at("from"));
    const to = str(f, at("to")) || from;
    const title = str(f, at("title")).replace(/\r\n/g, "\n").slice(0, 120);
    const subtitle = str(f, at("subtitle")).slice(0, 300);
    const label = str(f, at("cta_label")).slice(0, 32);
    if (!from && !title && !subtitle && !label) continue;
    const n = entries.length + 1;
    if (!isCheckpointDay(from) || !isCheckpointDay(to) || to < from) { problems.push(`Texto programado ${n}: escolha o primeiro e o último dia (o último não pode vir antes).`); continue; }
    const dest = label ? parseDest(f, `hero_sched_${i}_cta`) : null;
    if (label && !dest) { problems.push(`Texto programado ${n}: escolha para onde o botão leva.`); continue; }
    if (!title && !subtitle && !dest) { problems.push(`Texto programado ${n}: escreva um título, um texto ou um botão.`); continue; }
    if (entries.some((e) => !(to < e.from || from > e.to))) { problems.push(`Texto programado ${n}: o período encosta em outro texto programado.`); continue; }
    entries.push({ from, to, ...(title ? { title } : {}), ...(subtitle ? { subtitle } : {}), ...(dest ? { cta: { label, dest } } : {}) });
  }
  return { entries: entries.length > 0 ? entries.sort((a, b) => (a.from < b.from ? -1 : 1)) : undefined, problems };
}

/** A tile colour from the form: a theme token or `#rrggbb`; anything else = none (the region's colour). */
function parseTileColor(value: string): Color | undefined {
  if (value === "token:region-primary" || value === "token:ground" || value === "token:near-black") return value;
  return /^#[0-9a-fA-F]{6}$/.test(value) ? (value.toLowerCase() as Color) : undefined;
}

/**
 * The image grid's tile rows `tile_<i>_*` (i < `tile_count`), in order. A row with neither a name nor a picture is an empty slot and is skipped;
 * a row missing its name or its destination is reported in plain words (`problems`) instead of reaching the validator as a cryptic path.
 * Tile pictures are always decorative: the tile's name is the link text.
 */
export function parseGridTiles(f: Fields): { tiles: GridTile[]; problems: string[] } {
  const tiles: GridTile[] = [];
  const problems: string[] = [];
  const rows = clamp(Math.round(num(f, "tile_count", 0)), 0, MAX_GRID_TILES);
  let n = 0; // the tile's number as the editor shows it (empty slots don't count)
  for (let i = 0; i < rows; i++) {
    const label = str(f, `tile_${i}_label`);
    const assetId = str(f, `tile_${i}_image`);
    if (!label && !assetId) continue;
    n++;
    const dest = parseDest(f, `tile_${i}`);
    if (!label) problems.push(`Bloco ${n}: falta o nome.`);
    if (!dest) problems.push(`Bloco ${n}${label ? ` ("${label}")` : ""}: escolha para onde ele leva.`);
    if (!label || !dest) continue;
    const caption = str(f, `tile_${i}_caption`);
    const posted = str(f, `tile_${i}_format`);
    const format = (TILE_FORMATS as readonly string[]).includes(posted) ? (posted as TileFormat) : undefined;
    if (format === "product" && dest.kind !== "collection-page" && dest.kind !== "ink-collection") {
      problems.push(`Bloco ${n} ("${label}"): o formato “camiseta da coleção” precisa levar para uma coleção (a camiseta vem dela).`);
      continue;
    }
    // A banner's picture may carry meaning (a described creative); a classic tile's is always decorative (its name is the link text).
    const alt = format === "banner" ? str(f, `tile_${i}_alt`).slice(0, 160) : "";
    const tile: GridTile = { label, ...(caption ? { caption } : {}), ...(assetId ? { image: { assetId, alt, decorative: alt === "" } } : {}), dest };
    if (format) {
      tile.format = format;
      const color = parseTileColor(str(f, `tile_${i}_color`));
      if (color) tile.color = color;
      const tone = str(f, `tile_${i}_tone`);
      if (tone === "light" || tone === "dark") tile.tone = tone;
    }
    const cta = str(f, `tile_${i}_cta`).slice(0, MAX_TILE_CTA).trim();
    if (cta) tile.cta = cta;
    // Checkpoints: the day the block opens (the browser's date field posts YYYY-MM-DD) and the block in evidence. Only posted in that composition.
    const opensAt = str(f, `tile_${i}_opens`);
    if (opensAt && !isCheckpointDay(opensAt)) problems.push(`Bloco ${n} ("${label}"): a data de abertura não é válida.`);
    else if (opensAt) tile.opensAt = opensAt;
    const closesAt = str(f, `tile_${i}_closes`);
    if (closesAt && !isCheckpointDay(closesAt)) problems.push(`Bloco ${n} ("${label}"): a data de encerramento não é válida.`);
    else if (closesAt && tile.opensAt && closesAt < tile.opensAt) problems.push(`Bloco ${n} ("${label}"): o encerramento vem antes da abertura.`);
    else if (closesAt) tile.closesAt = closesAt;
    if (f.get(`tile_${i}_highlight`) !== null) tile.highlight = true;
    // A veil behind the text: only where text sits on a picture (never the product card, whose text is on a plain colour).
    const veil = str(f, `tile_${i}_veil`);
    if (format !== "product" && (TILE_VEILS as readonly string[]).includes(veil)) tile.veil = veil as TileVeil;
    if (format === "banner") {
      const mobileId = str(f, `tile_${i}_image_mobile`);
      if (mobileId) tile.imageMobile = { assetId: mobileId, alt: "", decorative: true };
      const point = (x: string, y: string) => ({ x: clamp(Math.round(num(f, `tile_${i}_${x}`, 50)), 0, 100), y: clamp(Math.round(num(f, `tile_${i}_${y}`, 50)), 0, 100) });
      const focal = { mobile: point("fmx", "fmy"), desktop: point("fdx", "fdy") };
      if (focal.mobile.x !== 50 || focal.mobile.y !== 50 || focal.desktop.x !== 50 || focal.desktop.y !== 50) tile.focal = focal;
    }
    tiles.push(tile);
  }
  if (problems.length === 0 && tiles.length < MIN_GRID_TILES) problems.push(`A grade precisa de pelo menos ${MIN_GRID_TILES} blocos.`);
  return { tiles, problems };
}

function parseGridLayout(f: Fields, current: GridLayout | undefined): GridLayout {
  const columns = Number(str(f, "grid_columns"));
  const aspect = str(f, "grid_aspect");
  const labels = str(f, "grid_labels");
  return {
    columns: (GRID_COLUMNS as readonly number[]).includes(columns) ? (columns as GridLayout["columns"]) : current?.columns ?? 4,
    aspect: (GRID_ASPECTS as readonly string[]).includes(aspect) ? (aspect as GridLayout["aspect"]) : current?.aspect ?? "portrait",
    labels: (GRID_LABELS as readonly string[]).includes(labels) ? (labels as GridLayout["labels"]) : current?.labels ?? "below",
  };
}

const inkIds = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((id): id is string => typeof id === "string" && /^\d{1,20}$/.test(id)))].slice(0, MAX_ARRANGED_IDS) : []);

/**
 * The order / hidden products of the section's COLLECTION, from the panel's list (`source_arrangement`, JSON), which says which collection it was drawn
 * for (`source_arrangement_for`): they only apply to THAT collection, and they belong to the collection (every section built on it and its page follow
 * them: `set-collection-arrangement`). Null = no list for this collection (another collection was chosen, or the collection did not resolve, so no list
 * was drawn): what is saved stays, so a save never wipes the owner's order.
 */
export function parseCollectionArrangement(f: Fields, ref: CollectionRef): { productIds: string[]; hiddenIds: string[] } | null {
  const raw = f.get("source_arrangement");
  if (typeof raw !== "string" || str(f, "source_arrangement_for") !== `${ref.store}:${ref.collectionId}`) return null;
  try {
    const v = JSON.parse(raw) as { order?: unknown; productIds?: unknown; hiddenIds?: unknown };
    return { productIds: v.order === "manual" ? inkIds(v.productIds) : [], hiddenIds: inkIds(v.hiddenIds) };
  } catch {
    return null; // A malformed list is ignored like a missing one.
  }
}

/**
 * The section's own (older) order fields: kept as they are while the panel posts no list for this collection; dropped as soon as it does, since the
 * order then lives in the collection (`parseCollectionArrangement`). Choosing another collection starts with none.
 */
function legacyOrder(f: Fields, ref: CollectionRef, current: Source | undefined): Pick<Extract<Source, { kind: "ink-category" }>, "order" | "productIds" | "hiddenIds"> {
  if (parseCollectionArrangement(f, ref) === null && current?.kind === "ink-category" && current.store === ref.store && current.collectionId === ref.collectionId) {
    return { order: current.order, ...(current.productIds ? { productIds: current.productIds } : {}), ...(current.hiddenIds ? { hiddenIds: current.hiddenIds } : {}) };
  }
  return { order: "category" };
}

/** `max`: the most cards the section's display may show (a grid shows more than a carousel scrolls through). */
function parseSource(f: Fields, current: Source | undefined, max: number): Source | undefined {
  const kind = str(f, "source_kind");
  if (kind === "editorial-module") {
    const key = str(f, "source_module");
    return (EDITORIAL_MODULE_KEYS as readonly string[]).includes(key) ? { kind: "editorial-module", key: key as (typeof EDITORIAL_MODULE_KEYS)[number] } : current;
  }
  if (kind === "ink-category") {
    const ref = parseCollectionRef(str(f, "source_collection"));
    if (!ref) return current;
    return { kind: "ink-category", ...ref, ...legacyOrder(f, ref, current), limit: clamp(Math.round(num(f, "source_limit", 6)), MIN_SECTION_PRODUCTS, max) };
  }
  if (kind === "umapenca") {
    // Checkboxes `source_up_<kind>`: none ticked keeps the current source (the schema refuses an empty list anyway).
    const articleKinds = ARTICLE_KINDS.filter((k) => f.get(`source_up_${k}`) !== null);
    if (articleKinds.length === 0) return current;
    return { kind: "umapenca", articleKinds, limit: clamp(Math.round(num(f, "source_limit", 8)), MIN_SECTION_PRODUCTS, max) };
  }
  return current;
}

/**
 * Initial values of the customizer-card fields in the section editor. The suggested texts only fill a card that does not exist yet: once the card
 * is saved, what was saved is shown as-is — an optional description saved empty stays empty instead of coming back on the next save.
 */
export function customizerCardFieldDefaults(card: Section["customizerCard"]): { title: string; button: string; description: string } {
  if (!card) return { title: "Personalize a sua nesse modelo", button: "Personalizar", description: "Escolha as palavras que contam sua história" };
  return { title: card.title, button: card.button, description: card.description ?? "" };
}

export function parseSectionForm(f: Fields, section: Section): Partial<Editable> {
  const patch: Partial<Editable> = {};
  // A field that is not in the form is left alone; a field that is present and empty clears the value (a carousel's title is then rejected).
  if (f.get("title") !== null) patch.title = str(f, "title") || undefined;
  if (f.get("subtitle") !== null) patch.subtitle = str(f, "subtitle") || undefined;
  // "Aparece em" (Sul's editor): one box per region; all of them (or none) = every region, stored as nothing.
  if (f.get("regions_field") !== null) {
    const chosen = REGION_SLUGS.filter((r) => f.get(`region_${r}`) !== null);
    patch.regions = chosen.length === 0 || chosen.length === REGION_SLUGS.length ? undefined : chosen;
  }
  if (section.template === "product-carousel" || section.template === "campaign" || section.template === "hero" || section.template === "city-styles" || section.template === "states" || section.template === "page-hero" || section.template === "image-grid") {
    patch.appearance = parseAppearance(f, section.appearance);
  }
  if (section.template === "product-carousel") {
    // Carousel or grid ("carousel" is never stored: absent means carousel, so the sections saved before the grid existed stay as they were).
    const posted = str(f, "layout_display");
    const display: ProductDisplay | undefined = f.get("layout_display") === null ? section.layout?.display : posted === "grid" || posted === "paged" ? posted : undefined;
    patch.cta = parseCta(f);
    const max = maxSectionProducts(display);
    let source = parseSource(f, section.source, max);
    if (source) {
      const rawSort = f.get("source_sort");
      const sort = rawSort === null ? section.source?.sort : isProductSort(str(f, "source_sort")) ? str(f, "source_sort") : undefined;
      const { sort: _oldSort, ...rest } = source;
      void _oldSort;
      source = sort && isProductSort(sort) ? { ...rest, sort } : rest;
    }
    // A grid turned back into a carousel: a source kept as it was (its collection did not resolve in the form) still fits the smaller ceiling.
    patch.source = source && "limit" in source && source.limit > max ? { ...source, limit: max } : source;
    const variant = str(f, "layout_variant") === "poster" ? "poster" : "standard";
    const tone = str(f, "layout_tone") === "dark" ? "dark" : "light";
    const surfaceRaw = str(f, "layout_surface");
    const surface = surfaceRaw === "paper" || surfaceRaw === "region-primary" ? surfaceRaw : "plain";
    // The buy button: the checkbox and its text (empty = "Ver produto"); a form without the block keeps what is saved.
    const buyLabel = f.get("layout_buy_present") === null ? section.layout?.buyLabel : f.get("layout_buy") !== null ? str(f, "layout_buy_label").slice(0, MAX_BUY_LABEL).trim() || DEFAULT_BUY_LABEL : undefined;
    // Its style: under the price (never stored) or the cart on the picture; it goes with the label.
    const buyStyle = !buyLabel ? undefined : f.get("layout_buy_present") === null ? section.layout?.buyStyle : postedBuyStyle(str(f, "layout_buy_style"));
    // Tags on the pictures: the "% OFF" of a promotion and/or the section's own text (an empty text is no tag); a form without the block keeps them.
    let tags: ProductTags | undefined = section.layout?.tags;
    if (f.get("tags_present") !== null) {
      const text = f.get("tags_custom") !== null ? str(f, "tags_text").slice(0, MAX_TAG_TEXT).trim() : "";
      const next: ProductTags = { ...(f.get("tags_discount") !== null ? { discount: true as const } : {}), ...(text ? { text, ...(f.get("tags_on_sale") !== null ? { onSale: true as const } : {}) } : {}), ...(tagColor(str(f, "tags_color")) ? { color: tagColor(str(f, "tags_color"))! } : {}) };
      tags = next.discount || next.text ? next : undefined;
    }
    // The section's colour as glass: posted with the layout (a form without the block keeps what is saved).
    const glass = f.get("layout_surface") === null ? section.layout?.glass : f.get("layout_glass") !== null ? true : undefined;
    patch.layout = { variant, tone, surface, ...(display === "grid" || display === "paged" ? { display } : {}), ...(buyLabel ? { buyLabel } : {}), ...(buyStyle ? { buyStyle } : {}), ...(tags ? { tags } : {}), ...(glass ? { glass } : {}) };
  }
  if (section.template === "page-hero") {
    patch.cta = parseCta(f);
    patch.layout = { variant: "standard", tone: str(f, "layout_tone") === "light" ? "light" : "dark", surface: "region-primary" };
  }
  if (section.template === "product-carousel" && f.get("cc_present") !== null) {
    // The reserved first card ("personalize yours"). Only the reference and the card's own texts are stored; the model itself is validated on save and on publish.
    const customizerId = str(f, "cc_customizer");
    if (f.get("cc_show") !== null && customizerId) {
      const imageId = str(f, "cc_image");
      const alt = str(f, "cc_alt");
      patch.customizerCard = {
        customizerId,
        ...(imageId ? { image: { assetId: imageId, alt, decorative: alt === "" } } : {}),
        title: str(f, "cc_title"),
        ...(str(f, "cc_description") ? { description: str(f, "cc_description") } : {}),
        button: str(f, "cc_button"),
      };
    } else patch.customizerCard = undefined;
  }
  // A paged grid has no reserved first card (the same card on every page would push a product off each one), nor a "Ver todos": it IS all of them.
  if (section.template === "product-carousel" && patch.layout?.display === "paged") {
    patch.customizerCard = undefined;
    patch.cta = undefined;
  }
  // The checkpoints strip's button ("Ver calendário da Black"), posted only while that composition is chosen.
  if (section.template === "image-grid" && f.get("cta_kind") !== null) patch.cta = parseCta(f);
  if (section.template === "campaign") {
    patch.fallback = str(f, "fallback") === "fill" ? "fill" : "crops";
    // No button configured = the original "Encontrar minha cidade" search; a label without a destination is dropped, never a dead link.
    patch.cta = parseCta(f);
  }
  if (section.template !== "hero" && section.template !== "footer" && section.template !== "page-hero" && f.get("nav_present") !== null && f.get("page_scope") === null) {
    // "Mostrar no menu" + the apelido; unchecked clears it. An empty apelido is not defaulted here: the validator refuses it and says so.
    const navDest = str(f, "nav_dest") ? parsePageRef(str(f, "nav_dest")) : null;
    patch.nav = f.get("nav_show") !== null ? { label: str(f, "nav_label"), ...(navDest ? { dest: navDest } : {}) } : undefined;
  }
  if (section.template === "hero" && f.get("hero_colors_present") !== null) {
    // "Cores do lado do texto": "" = the theme's own; a colour not posted (the ground, absent from the three-card hero's form) keeps what was saved.
    const colors: HeroColors = {};
    for (const key of HERO_COLOR_KEYS) {
      const posted = f.get(`hc_${key}`);
      const value = posted === null ? section.heroColors?.[key] : str(f, `hc_${key}`);
      if (value && (/^#[0-9a-fA-F]{6}$/.test(value) || value.startsWith("token:"))) colors[key] = value as HeroColors[typeof key];
    }
    patch.heroColors = Object.keys(colors).length > 0 ? colors : undefined;
  }
  if (section.template === "states" && f.get("state_covers_present") !== null) {
    // One picture per state; an empty choice clears that state's cover (it then keeps the code's own cover, if any).
    const covers: Record<string, { assetId: string; alt: string; decorative: boolean }> = {};
    for (const uf of Object.keys(STATE_NAMES)) {
      const assetId = str(f, `state_cover_${uf}`);
      if (!assetId) continue;
      const alt = str(f, `state_alt_${uf}`);
      covers[uf] = { assetId, alt, decorative: alt === "" };
    }
    patch.stateCovers = Object.keys(covers).length > 0 ? covers : undefined;
  }
  if (section.template === "states" && f.get("state_choice_present") !== null) {
    // What a tap on a state does (absent = its page), and the band's ground when Aparência has neither colour nor picture: paper, or the page's own
    // ground (its text then follows the page). The text tone counts only over a picture of Aparência: over a colour it follows the colour.
    patch.stateAction = str(f, "state_action") === "finder" ? "finder" : undefined;
    patch.layout = { variant: "standard", tone: str(f, "layout_tone") === "dark" ? "dark" : "light", surface: str(f, "state_surface") === "plain" ? "plain" : "paper" };
  }
  if (section.template === "image-grid" && f.get("grid_present") !== null) {
    patch.grid = parseGridLayout(f, section.grid);
    patch.tiles = parseGridTiles(f).tiles; // the caller refuses the save when `parseGridTiles` reports problems
  }
  // The live banner: its model, its button and the examples it plays (one per line, as typed; the editor page points out a line that does not fit).
  if (section.template === "personalization-live" && f.get("live_customizer") !== null) {
    const examples = str(f, "live_examples").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, MAX_LIVE_EXAMPLES).map((line) => line.slice(0, 160));
    patch.live = { customizerId: str(f, "live_customizer"), button: str(f, "live_button").slice(0, 32) || "Personalizar a minha", examples };
  }
  if (section.template === "city-styles" && f.get("count") !== null) patch.count = clamp(Math.round(num(f, "count", MAX_CITY_STYLES)), 1, MAX_CITY_STYLES);
  // A product section's period (the Black Month calendar): both days optional, the label shown while it is locked. Nothing set = no period.
  if (section.template === "product-carousel" && f.get("period_present") !== null) {
    const opensAt = str(f, "period_from");
    const closesAt = str(f, "period_to");
    const label = str(f, "period_label").slice(0, 40);
    patch.period = isCheckpointDay(opensAt) || isCheckpointDay(closesAt)
      ? { ...(isCheckpointDay(opensAt) ? { opensAt } : {}), ...(isCheckpointDay(closesAt) ? { closesAt } : {}), ...(label ? { label } : {}) }
      : undefined;
    // Sealing its collection only means something with a first day (before it, the collection's page is a padlock).
    patch.sealCollections = patch.period?.opensAt && f.get("period_seal") !== null ? true : undefined;
  }
  if (section.template === "hero" && f.get("hero_sched_present") !== null) patch.heroSchedule = parseHeroSchedule(f).entries;
  if (f.get("variant_present") !== null) {
    // The composition: one of the template's own, or the original ("" / anything else: never stored).
    const posted = str(f, "variant");
    patch.variant = variantsOf(section.template).includes(posted) ? (posted as Section["variant"]) : undefined;
  }
  // The countdown's end, typed in Brasília time: only in that composition (any other clears it; an empty or half-typed value is simply not stored, and
  // a countdown without its end is refused at publish time).
  if (section.template === "campaign" && f.get("variant_present") !== null) {
    const variant = "variant" in patch ? patch.variant : section.variant;
    const typed = variant === "countdown" ? fromBrasiliaInput(str(f, "countdown_ends").replace(" ", "T")) : undefined;
    patch.countdownEndsAt = typed ?? undefined;
  }
  // The checkpoints' offers accumulate (posted with the blocks; only in that composition).
  if (section.template === "image-grid" && f.get("grid_present") !== null) {
    const variant = "variant" in patch ? patch.variant : section.variant;
    patch.accumulate = variant === "checkpoints" && f.get("checkpoints_accumulate") !== null ? true : undefined;
    patch.sealCollections = variant === "checkpoints" && f.get("checkpoints_seal") !== null ? true : undefined;
  }
  return patch;
}

/**
 * The hero's featured-product fields: `featured_1..MAX_FEATURED` hold "store:productId" (or nothing), and, for the "feature" opening, `featured_image_N` /
 * `featured_alt_N` that product's banner (an empty alt = decorative) and `featured_opens_N` what that banner opens ("city-journey" or nothing). Returns the references in slot order (empty slots closed up: the products are a
 * list, not fixed holes) and the malformed values, which are refused instead of silently dropped.
 */
export function parseFeaturedFields(f: Fields): { refs: FeaturedProductRef[]; invalid: string[] } {
  const refs: FeaturedProductRef[] = [];
  const invalid: string[] = [];
  for (let slot = 1; slot <= MAX_FEATURED; slot++) {
    const raw = str(f, `featured_${slot}`);
    if (!raw) continue;
    const m = /^(use-sul|use-norte|use-centro):(\d{1,20})$/.exec(raw);
    if (!m) {
      invalid.push(`posição ${slot}`);
      continue;
    }
    const assetId = str(f, `featured_image_${slot}`);
    const alt = str(f, `featured_alt_${slot}`).slice(0, 200);
    // The products marked on the banner (`featured_pins_N`, JSON [{ p: "store:id", x, y }]): only with a banner; a malformed list is an error.
    const pins = assetId ? parsePins(str(f, `featured_pins_${slot}`)) : [];
    if (pins === null) {
      invalid.push(`marcas da posição ${slot}`);
      continue;
    }
    // What the banner opens (`featured_opens_N`): only a banner without marks has a click of its own; anything else = the product.
    const opens = assetId && pins.length === 0 && str(f, `featured_opens_${slot}`) === "city-journey" ? ("city-journey" as const) : undefined;
    refs.push({ store: m[1] as CommerceStoreKey, productId: m[2], ...(assetId ? { image: { assetId, alt, decorative: alt === "" } } : {}), ...(pins.length > 0 ? { pins } : {}), ...(opens ? { opens } : {}) });
  }
  return { refs, invalid };
}

/** The marks posted for one banner: [] when none, null when the list is not one the editor writes (never half-read). */
function parsePins(raw: string): HeroPin[] | null {
  if (!raw) return [];
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(list) || list.length > MAX_HERO_PINS) return null;
  const pins: HeroPin[] = [];
  for (const item of list) {
    const m = item && typeof item === "object" ? /^(use-sul|use-norte|use-centro):(\d{1,20})$/.exec(String((item as { p?: unknown }).p)) : null;
    const { x, y } = item as { x?: unknown; y?: unknown };
    if (!m || typeof x !== "number" || typeof y !== "number" || !(x >= 0 && x <= 100) || !(y >= 0 && y <= 100)) return null;
    if (pins.some((p) => p.store === m[1] && p.productId === m[2])) return null;
    pins.push({ store: m[1] as CommerceStoreKey, productId: m[2], x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
  }
  return pins;
}

/** The "feature" opening's rotation (`featured_rotation`): "random" / "slide", or undefined for always the first. */
export const parseFeaturedRotation = (f: Fields): FeaturedRotation | undefined => {
  const posted = str(f, "featured_rotation");
  return (FEATURED_ROTATIONS as readonly string[]).includes(posted) ? (posted as FeaturedRotation) : undefined;
};
