import "server-only";
import { categoryLookup, collectionMembersInInkOrder, collectionPageSlug, libraryEntries, MIN_USABLE_PRODUCTS } from "../catalog/collection-source";
import { MAX_STORED_MEMBERS } from "../catalog/collections";
import { findCollection } from "../catalog/collections-file";
import type { OrderMember } from "@/components/admin/CollectionOrder";
import { getCatalog } from "../catalog/repository";
import { getRegionHome } from "../home";
import type { RegionSlug } from "../geo/regions";
import { storeOf } from "./scope";
import { arrangementOf, enabledInternalIds } from "../site-config/collections-enabled";
import { isUmaPencaSource, type Customizer, type Page, type ScopeDoc, type Section, type Source } from "../site-config/schema";
import { groundReadability, heroTextColors, readability, type ReadabilityIssue } from "./contrast";
import { fillTone } from "../site-config/color";
import { isArticleOfRegion } from "../umapenca/region";
import { readUmaPencaSnapshot } from "../umapenca/snapshot";
import { ARTICLE_KIND_LABELS } from "../umapenca/types";

/**
 * What the editor shows next to each section, and what blocks a publish. Real data only: editorial-module counts come from the same
 * `getRegionHome` the storefront uses; collection counts are the products that exist in the SAME store's catalog snapshot (never INK's
 * reported total). A section whose source cannot resolve is a problem in the editor and is left OUT of the storefront (no empty
 * carousel) — publishing it is refused so nobody ships one by accident.
 */
export type SourceStatus = { label: string; products: number | null; problem: string | null; internal?: boolean };

const REASONS: Record<string, string> = {
  "ink-collections-not-synced": "coleções da INK ainda não sincronizadas (rode npm run collections:sync)",
  "collection-not-found": "a coleção não existe mais no snapshot sincronizado",
  "collection-not-enabled": "coleção interna não habilitada no CMS (habilite na Biblioteca de coleções)",
  "collection-needs-resync": "registro antigo sem os produtos da coleção (rode npm run collections:sync de novo)",
  "collection-has-no-products": "nenhum produto da coleção existe no catálogo local",
  "collection-all-hidden": "todos os produtos da coleção estão escondidos (mostre algum na ordem dos produtos)",
  "manual-source-not-implemented": "curadoria manual ainda não disponível",
};

const EDITORIAL_LABEL = { terra: "Módulo editorial · Da Nossa Terra", recreations: "Módulo editorial · Redesenhos", lenda: "Módulo editorial · Linha Lenda", dizeres: "Módulo editorial · Fala daqui", ddd: "Módulo editorial · DDD" } as const;

const regionOf = (doc: ScopeDoc): RegionSlug => (doc.scope === "global" ? "sul" : (doc.scope as RegionSlug));

export function sourceStatus(section: Section, doc: ScopeDoc): SourceStatus | null {
  const src = section.source;
  if (!src) return null;
  const region = regionOf(doc);
  if (src.kind === "editorial-module") {
    const home = getRegionHome(region);
    const items = { terra: home.terra, recreations: home.recreations, lenda: home.feitoParaVoce, dizeres: home.fala, ddd: home.ddd }[src.key];
    return { label: EDITORIAL_LABEL[src.key], products: items.length, problem: items.length === 0 ? "o módulo não encontrou produtos no catálogo local" : null };
  }
  if (src.kind === "ink-category") {
    const collection = findCollection(src.store, src.collectionId);
    const arrangement = arrangementOf(doc, src.store, src.collectionId, src);
    const hidden = arrangement?.hiddenIds?.length ?? 0;
    const label = `${collection ? `Coleção INK · ${collection.name}` : `Coleção INK #${src.collectionId}`}${arrangement?.productIds?.length ? " · ordem manual" : ""}${hidden > 0 ? ` · ${hidden} escondido(s)` : ""}`;
    const catalog = getCatalog();
    const enabled = enabledInternalIds(doc, src.store);
    const lookup = categoryLookup((s) => catalog.productsOfStore(s), () => enabled, undefined, () => arrangement)(src);
    const entry = libraryEntries(src.store, enabled).find((e) => e.id === src.collectionId);
    const internal = entry?.visibility === "internal";
    if (lookup.status !== "ok") return { label, products: null, internal, problem: REASONS[lookup.reason] ?? lookup.reason };
    return { label, products: lookup.items.length, internal, problem: entry && entry.matchedCount < MIN_USABLE_PRODUCTS ? `só ${entry.matchedCount} produto(s) elegíveis (mínimo ${MIN_USABLE_PRODUCTS})` : null };
  }
  if (src.kind === "umapenca") {
    // Same rule as an INK collection: a carousel that would render empty is not published. The count is what the synced feed has now, for this region.
    const label = `Uma Penca · ${src.articleKinds.map((k) => ARTICLE_KIND_LABELS[k].plural).join(" e ")}`;
    const snapshot = readUmaPencaSnapshot();
    if (!snapshot) return { label, products: null, problem: "o feed da Uma Penca ainda não foi sincronizado (npm run umapenca:sync ou o cron)" };
    const products = snapshot.articles.filter((a) => src.articleKinds.includes(a.kind) && isArticleOfRegion(a, region)).length;
    return { label, products: Math.min(products, src.limit), problem: products === 0 ? "o feed da Uma Penca não tem produtos desse tipo para esta região agora" : null };
  }
  return { label: "Curadoria manual", products: null, problem: REASONS["manual-source-not-implemented"] };
}

/**
 * The saved collection's products for the section editor's order list: every product it keeps for showcases (MAX_STORED_MEMBERS), in INK's
 * order, read from the catalog snapshot like the storefront does. `undefined` when the section has no collection or it does not resolve.
 */
export function collectionOrderMembers(section: Section, doc: ScopeDoc): OrderMember[] | undefined {
  const src = section.source;
  if (src?.kind !== "ink-category") return undefined;
  const catalog = getCatalog();
  const items = collectionMembersInInkOrder((s) => catalog.productsOfStore(s), enabledInternalIds(doc, src.store), src.store, src.collectionId, MAX_STORED_MEMBERS);
  return items && items.length > 0 ? items.map((i) => ({ id: i.id, name: i.name, context: i.context, price: i.price, imageUrl: i.imageUrl })) : undefined;
}

/** How the document arranges the section's collection now (the collection's own, or an older one of a section), for the order list's starting point. */
export function collectionOrderArrangement(section: Section, doc: ScopeDoc): { productIds?: string[]; hiddenIds?: string[] } | undefined {
  const src = section.source;
  if (src?.kind !== "ink-category") return undefined;
  const a = arrangementOf(doc, src.store, src.collectionId, src);
  return a ? { ...(a.productIds ? { productIds: [...a.productIds] } : {}), ...(a.hiddenIds ? { hiddenIds: [...a.hiddenIds] } : {}) } : undefined;
}

/** Why a collection cannot be used as a section source in this document, in Portuguese, or null when it can. Used by the actions BEFORE saving. */
export function sourceProblem(source: Source, doc: ScopeDoc): string | null {
  if (source.kind !== "ink-category") return null;
  // A region only uses collections of ITS OWN INK store: never another region's, whatever the form said.
  if (doc.scope !== "global" && source.store !== storeOf(doc.scope as RegionSlug)) return "Essa coleção pertence a outra loja da INK: cada região usa só as coleções da loja que vende nela.";
  const entry = libraryEntries(source.store, enabledInternalIds(doc, source.store)).find((e) => e.id === source.collectionId);
  if (!entry) return "Essa coleção não existe no snapshot sincronizado.";
  if (entry.selectable) return null;
  if (entry.reason === "needs-resync") return "Esse registro é de uma sincronização antiga; rode npm run collections:sync.";
  if (entry.reason === "too-few-products") return `Só ${entry.matchedCount} produto(s) dessa coleção existem no catálogo local (mínimo ${MIN_USABLE_PRODUCTS}).`;
  return "Coleção interna: habilite-a primeiro na Biblioteca de coleções.";
}

/** Blocking problems for the ACTIVE sections of a document. */
export function collectionProblems(doc: ScopeDoc): string[] {
  const out: string[] = [];
  for (const s of doc.home?.sections ?? []) {
    if (!s.active) continue;
    const name = `"${s.title ?? s.id}"`;
    if (s.source && s.source.kind !== "editorial-module") {
      const status = sourceStatus(s, doc);
      if (status?.problem) out.push(`${name}: ${status.problem}`);
    }
    // The countdown band cannot draw without the moment it counts to (one that already passed is not a problem: the band is simply not there).
    if (s.template === "campaign" && s.variant === "countdown" && !s.countdownEndsAt) out.push(`${name}: falta a data em que a contagem regressiva termina`);
    // An internal collection has no verified public page: a "Ver todos" pointing at it would be an invented URL.
    if (s.cta?.dest.kind === "ink-collection") {
      const c = findCollection(s.cta.dest.store, s.cta.dest.collectionId);
      if (!c?.isAvailable) out.push(`${name}: o botão "Ver todos" aponta para uma coleção interna ou inexistente (sem página pública verificada)`);
    }
    if (s.cta?.dest.kind === "customizer") {
      const id = s.cta.dest.customizerId;
      if (!doc.customizers?.some((m) => m.id === id && m.active)) out.push(`${name}: o botão aponta para um modelo de Personalização que não existe ou está desativado`);
    }
    if (s.cta?.dest.kind === "collection-page" && !collectionPageSlug(doc, s.cta.dest.store, s.cta.dest.collectionId)) out.push(`${name}: o botão "Ver todos" aponta para a página de uma coleção que a região não pode mostrar (interna não habilitada, sem produtos ou inexistente)`);
    for (const t of s.tiles ?? []) {
      if (t.dest.kind === "customizer") {
        const id = t.dest.customizerId;
        if (!doc.customizers?.some((m) => m.id === id && m.active)) out.push(`${name}: o bloco "${t.label}" aponta para um modelo de Personalização que não existe ou está desativado`);
      }
      if (t.dest.kind === "collection-page" && !collectionPageSlug(doc, t.dest.store, t.dest.collectionId)) out.push(`${name}: o bloco "${t.label}" aponta para a página de uma coleção que a região não pode mostrar`);
      if (t.dest.kind !== "ink-collection") continue;
      const c = findCollection(t.dest.store, t.dest.collectionId);
      if (!c?.isAvailable) out.push(`${name}: o bloco "${t.label}" aponta para uma coleção interna ou inexistente (sem página pública verificada)`);
    }
  }
  return out;
}

/** The text tone a section actually renders with: carousels follow their layout; the hero is dark text and the campaign white text by design. */
export function sectionTone(section: Section): "light" | "dark" | null {
  if (section.template === "product-carousel") return section.layout?.tone ?? "light";
  if (section.template === "hero") return "light";
  if (section.template === "campaign") return "dark";
  if (section.template === "city-styles" || section.template === "states") return section.layout?.tone ?? "light";
  if (section.template === "image-grid") return "light"; // dark title over the section's own background
  return null;
}

/** `ground`: the colour of the page (or home) ground behind the section ("Fundo da página"/"Fundo da home"); absent = the region's own light ground. */
export function sectionReadability(section: Section, ground?: string): ReadabilityIssue[] {
  if (section.template === "campaign" && (section.variant === "split" || section.variant === "countdown")) {
    // The split campaign draws its picture on the other half and the countdown band draws none; both pick their text by the colour of their panel
    // (white on a dark one, ink on a light one), so only that colour is judged, against the text it really gets. No colour: the region's own, under white text.
    const fill = section.appearance.fill;
    if (fill.kind === "none") return [];
    return readability(section.appearance, fillTone(fill) === "light" ? "dark" : "light", false);
  }
  if (section.template === "states") {
    // The state chooser: with neither colour nor picture its text follows its ground (paper, or the page's own: "Fundo da página"), nothing to judge;
    // over a colour it takes the colour's own text, as the split campaign does; only over a picture the chosen tone counts (below).
    const fill = section.appearance.fill;
    const pictured = Boolean(section.appearance.image?.mobile || section.appearance.image?.desktop);
    if (!pictured && fill.kind === "none") return [];
    if (!pictured) return readability(section.appearance, fillTone(fill) === "light" ? "dark" : "light", false);
  }
  const tone = sectionTone(section);
  if (!tone) return [];
  const image = section.appearance.image;
  const hasImage = Boolean(image?.mobile || image?.desktop);
  // The campaign keeps its own dark surface (with product crops) when it has neither image nor fill, so only judge what is configured.
  if (section.template === "campaign" && !hasImage && section.appearance.fill.kind === "none") return [];
  // A carousel whose colour is glass shows the page's ground through it: judged on the mix, not on the colour.
  const glassOver = section.template === "product-carousel" && section.layout?.glass === true ? (ground ?? "token:ground") : undefined;
  return readability(section.appearance, tone, hasImage, heroTextColors(section), glassOver);
}

/** Blocking readability problems of a page's own ground (its text over its colour); warnings stay in the editor. */
export function pageGroundProblems(page: Page): string[] {
  return page.backdrop ? groundReadability(page.backdrop).filter((i) => i.level === "blocking").map((i) => `Fundo da página: ${i.message}`) : [];
}

/** Blocking readability problems of the ACTIVE sections (warnings are shown in the editor but never stop a publish). */
export function readabilityProblems(doc: ScopeDoc, groundColor: string | undefined = doc.home?.backdrop?.color): string[] {
  const ground = doc.home?.backdrop ? groundReadability(doc.home.backdrop).filter((i) => i.level === "blocking").map((i) => `Fundo da home: ${i.message}`) : [];
  return [...ground, ...(doc.home?.sections ?? []).filter((s) => s.active).flatMap((s) => sectionReadability(s, groundColor).filter((i) => i.level === "blocking").map((i) => `"${s.title ?? s.id}": ${i.message}`))];
}

/** Why a personalization model cannot be published (empty = it can): its collection must be real, in the region's own store and, when internal, enabled. */
export function customizerProblems(doc: ScopeDoc, model: Customizer): string[] {
  const out: string[] = [];
  const name = `"${model.name}"`;
  if (doc.scope === "global") return [`${name}: modelos pertencem a uma região`];
  const store = storeOf(doc.scope as RegionSlug);
  const source = model.source;
  // An Uma Penca model ("Crie a sua" caneca/ecobag) has no INK collection or product to check: only the page requirements below apply.
  if (isUmaPencaSource(source)) {
    if (model.inkProductId) out.push(`${name}: um modelo da Uma Penca não tem produto da INK`);
  } else if (source.store !== store) out.push(`${name}: a coleção pertence a outra loja da INK`);
  else {
    const entry = libraryEntries(source.store, enabledInternalIds(doc, source.store)).find((e) => e.id === source.collectionId);
    const record = findCollection(source.store, source.collectionId);
    if (!entry || !record) out.push(`${name}: a coleção ${source.collectionId} não existe no snapshot sincronizado`);
    else if (!entry.selectable && entry.visibility === "internal" && !entry.enabled) out.push(`${name}: a coleção é interna; habilite-a na Biblioteca antes de publicar o modelo`);
    if (model.inkProductId) {
      const products = getCatalog().productsOfStore(source.store);
      if (!products.merch.has(model.inkProductId) && !products.cityDesigns.has(model.inkProductId)) out.push(`${name}: o produto de destino ${model.inkProductId} não está no catálogo desta loja`);
      else if (record && !record.memberIds.includes(model.inkProductId)) out.push(`${name}: o produto de destino não pertence à coleção escolhida`);
    }
  }
  if (model.active && !model.pageMockup && !model.inkUrl) out.push(`${name}: falta a imagem (mockup) da página de personalização`);
  if (model.fields.length === 0 && !model.lineGroup && !model.studioArts?.length && !model.inkUrl) out.push(`${name}: cadastre ao menos um campo, um grupo de linhas ou uma arte do estúdio`);
  return out;
}
