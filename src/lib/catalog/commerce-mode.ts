import "server-only";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { catalogSnapshotDir, commerceModeSetting, commerceSimulationAllowed, commerceStorePriorityOverride } from "../config/env";
import { processSlot } from "../process-slot";
import { REGIONS, REGION_SLUGS, SINGLE_STORE_KEY, type CommerceStoreKey, type RegionSlug } from "../geo/regions";
import { LEGACY_STORE_URLS } from "../site";
import type { CatalogSource } from "./types";

/**
 * THE single place that decides how commerce is organized for a request: which store's catalog a region shows, where it buys, which cart
 * mirror it uses, and which data directory every catalog reader serves from. Nothing else should read `REGIONS[r].storeKey` to decide a
 * purchase or catalog source (docs/migracao-ink/origens-storefront-unificado-preparacao.md, "pontos comerciais").
 *
 *   multi-store (today):  /sul → use-sul, /norte → use-norte, /centro-oeste → use-centro — catalog AND purchase; data in <snapshot dir>/
 *   single-store (future): every region → use-sul — catalog filtered per region, purchase in use-sul; data in <snapshot dir>/loja-unica/
 *
 * The mode is ONE switch (`COMMERCE_MODE`) bound to its data: catalog, garment pieces, collections and recommendations of a mode live in
 * that mode's directory, so a catalog can never be paired with the other mode's purchase ids. `single-store` is only EFFECTIVE when
 * everything below holds; otherwise the whole storefront keeps serving `multi-store` (the legacy files, always kept current by the regular
 * syncs) and the reason is reported in /api/ready and the boot log. Rolling back = unsetting `COMMERCE_MODE`; nothing is rewritten.
 *
 *   1. COMMERCE_MODE=single-store, spelled exactly (anything else is diagnosed and ignored);
 *   2. <snapshot dir>/loja-unica/catalog-snapshot.json exists and declares `source.mode = "single-store"` for SINGLE_STORE_KEY;
 *   3. no COMMERCE_STORE_PRIORITY override (an independent ranking flag would contradict the mode);
 *   4. a SIMULATION snapshot only with COMMERCE_SIMULATION=on (local preview), and its items are never sellable (commerce.ts);
 *   5. a REAL (non-simulation) snapshot only when every external dependency in SINGLE_STORE_DEPENDENCIES is marked ready — today none is,
 *      so the commercial switch is blocked by construction until those are delivered and confirmed in code.
 */

export type CommerceMode = "multi-store" | "single-store";

export { SINGLE_STORE_KEY };

/** Sub-directory of the snapshot directory (the Volume) that holds the single-store data set. */
export const SINGLE_STORE_DIR = "loja-unica";

/**
 * What the single store needs OUTSIDE this storefront before it may sell. Flipping one to `ready: true` is a reviewed code change, made
 * only after the dependency is delivered and verified — never an env var. Until all are ready, a real single-store snapshot is refused.
 */
export const SINGLE_STORE_DEPENDENCIES: ReadonlyArray<{ id: string; ready: boolean; detail: string }> = [
  {
    id: "cart-mirror-worker",
    ready: true,
    detail:
      "worker-lojas#25 (no ar em 16/10/2026, use-sul-widget a58d66e4): a usesul atende Sul/Norte/CO pela região de origem (SERVE_REGIONS + cookie origens_r); o espelho volta para /<região> com o cart_ref, lido pela chave da Sul (cartRegionFor)",
  },
  {
    id: "buy-session-worker",
    ready: true,
    detail: "worker-lojas#25: a sessão de compra (?ls=) é da loja, não da região — a usesul atende listas montadas em qualquer região; o storefront cunha a sessão na loja que vende",
  },
  {
    id: "checkout-theme",
    ready: true,
    detail: "logo nova (três regiões) e nome da loja trocados no painel da INK da usesul pelo dono em 16/10/2026; os textos do storefront já são neutros (checkoutStoreFor)",
  },
  {
    id: "cms-references",
    ready: true,
    detail:
      "não bloqueia: refs antigas de use-norte/use-centro deixam de resolver sem quebrar (a seção some, o painel diz o motivo) e o painel só oferece as coleções da use-sul depois da virada — re-apontar as vitrines de Norte/CO logo após ligar",
  },
];

export type CommercePlan = {
  /** What COMMERCE_MODE asked for (invalid values already folded into multi-store). */
  requested: CommerceMode;
  /** What is actually served. */
  effective: CommerceMode;
  /** The served single-store data is a simulation (local preview only). Always false in multi-store. */
  simulation: boolean;
  /** Directory every catalog-family reader (catalog, garment pieces, collections, recommendations) serves from. */
  dataDir: string;
  /** Source declared by the served single-store snapshot (null in multi-store). */
  source: Extract<CatalogSource, { mode: "single-store" }> | null;
  /** Why the effective mode differs from the requested one, or what is pending. Empty when nothing to report. */
  diagnostics: string[];
};

/** Catalog AND purchase store of a region under a given mode. The only mapping the rest of the code should use. */
export function storeForRegionIn(mode: CommerceMode, region: RegionSlug): CommerceStoreKey {
  return mode === "single-store" ? SINGLE_STORE_KEY : REGIONS[region].storeKey;
}

/** Regions whose purchases happen in a store under a given mode (the inverse; never `find()` on REGIONS). */
export function regionsOfStoreIn(mode: CommerceMode, store: CommerceStoreKey): RegionSlug[] {
  return REGION_SLUGS.filter((r) => storeForRegionIn(mode, r) === store);
}

/**
 * Which region's cart-mirror entry (origin, cart page, Worker KV — src/lib/cart-mirror/constants.ts) a region uses. Multi-store: its own.
 * Single-store: the single store's (use-sul ⇒ "sul"). Navigation region and supplying store are different things: /norte stays /norte,
 * only the cart lives at the single store.
 */
export function cartRegionIn(mode: CommerceMode, region: RegionSlug): RegionSlug {
  return mode === "single-store" ? "sul" : region;
}

export function singleStoreDataDir(base: string = catalogSnapshotDir()): string {
  return path.join(base, SINGLE_STORE_DIR);
}

type SourceRead = { ok: true; source: Extract<CatalogSource, { mode: "single-store" }> } | { ok: false; reason: string };

// A process slot (process-slot.ts): the 100 MB snapshot is parsed here once per change and process, not once per module graph.
const sourceSlot = processSlot<{ file: string; mtimeMs: number; read: SourceRead }>("commerce-source");

/** Reads only what the plan needs from the single-store snapshot (cached by mtime: a stat per call). */
function readSingleStoreSource(file: string): SourceRead {
  let mtimeMs = 0;
  try {
    mtimeMs = statSync(file).mtimeMs;
  } catch {
    return { ok: false, reason: `sem ${file}` };
  }
  const known = sourceSlot.value;
  if (known && known.file === file && known.mtimeMs === mtimeMs) return known.read;
  let read: SourceRead;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as { version?: unknown; source?: CatalogSource; stores?: Record<string, unknown> };
    const s = parsed.source;
    if (parsed.version !== 1 || typeof parsed.stores !== "object" || parsed.stores === null) read = { ok: false, reason: "snapshot da loja única fora do formato" };
    else if (!s || s.mode !== "single-store") read = { ok: false, reason: "snapshot da loja única não declara source.mode=single-store" };
    else if (s.storeKey !== SINGLE_STORE_KEY) read = { ok: false, reason: `snapshot da loja única é de ${s.storeKey}, esperado ${SINGLE_STORE_KEY}` };
    else if (Object.keys(parsed.stores).some((k) => k !== SINGLE_STORE_KEY)) read = { ok: false, reason: "snapshot da loja única contém outras lojas" };
    else read = { ok: true, source: s };
  } catch (err) {
    read = { ok: false, reason: `snapshot da loja única ilegível (${err instanceof Error ? err.message : "erro"})` };
  }
  sourceSlot.value = { file, mtimeMs, read };
  return read;
}

let lastLogged = "";

/** `dependencies`: tests only (the gate with one still pending). */
export function commercePlan(dependencies: ReadonlyArray<{ id: string; ready: boolean }> = SINGLE_STORE_DEPENDENCIES): CommercePlan {
  const base = catalogSnapshotDir();
  const setting = commerceModeSetting();
  const diagnostics: string[] = [];
  if (setting.invalid) diagnostics.push(`COMMERCE_MODE="${setting.raw}" inválido (use multi-store ou single-store): mantido multi-store`);
  const legacy: CommercePlan = { requested: setting.mode, effective: "multi-store", simulation: false, dataDir: base, source: null, diagnostics };
  if (setting.mode !== "single-store") return report(legacy);

  const refuse = (reason: string) => {
    diagnostics.push(`loja única recusada: ${reason} — servindo multi-store`);
    return report(legacy);
  };
  let priority: CommerceStoreKey[] | null;
  try {
    priority = commerceStorePriorityOverride();
  } catch (err) {
    return refuse(err instanceof Error ? err.message : "COMMERCE_STORE_PRIORITY inválido");
  }
  if (priority) return refuse("COMMERCE_STORE_PRIORITY definido junto com COMMERCE_MODE=single-store (flags independentes contraditórias)");

  const dir = singleStoreDataDir(base);
  const read = readSingleStoreSource(path.join(dir, "catalog-snapshot.json"));
  if (!read.ok) return refuse(read.reason);
  if (read.source.simulation) {
    if (!commerceSimulationAllowed()) return refuse("o snapshot é uma SIMULAÇÃO e COMMERCE_SIMULATION não está ligado");
    diagnostics.push("SIMULAÇÃO: itens ocultos na INK aparecem como ativados e sem link de compra; não usar em produção");
  } else {
    const pending = dependencies.filter((d) => !d.ready);
    if (pending.length > 0) return refuse(`dependências externas pendentes: ${pending.map((d) => d.id).join(", ")}`);
  }
  return report({ requested: "single-store", effective: "single-store", simulation: read.source.simulation, dataDir: dir, source: read.source, diagnostics });
}

/** Logs the decision once per change (the plan is evaluated on every request; the log is not). */
function report(plan: CommercePlan): CommercePlan {
  const line = `${plan.requested}→${plan.effective}${plan.simulation ? " (simulação)" : ""}${plan.diagnostics.length ? `: ${plan.diagnostics.join("; ")}` : ""}`;
  if (line !== lastLogged && (plan.requested !== "multi-store" || plan.diagnostics.length > 0)) {
    lastLogged = line;
    console.warn(`[commerce] ${line}`);
  }
  return plan;
}

/** Shorthands for the effective plan. */
export const storeForRegion = (region: RegionSlug): CommerceStoreKey => storeForRegionIn(commercePlan().effective, region);

/**
 * How the storefront names and links the store where a region's purchase is finished (announcement bar, footer). Regional mode: the region's own
 * store ("loja Use Norte", usenorte). Single-store mode: the single store, named neutrally, since it sells the three regions (the checkout's own
 * name and logo are the `checkout-theme` dependency).
 */
/** Single-store mode: the region to send along on links to the single store (the INK Worker shows that region there); null in regional mode. */
export function regionCarryFor(region: RegionSlug): { region: RegionSlug; host: string } | null {
  if (commercePlan().effective !== "single-store") return null;
  return { region, host: new URL(LEGACY_STORE_URLS.sul).host };
}

export function checkoutStoreFor(region: RegionSlug): { finishIn: string; linkLabel: string; url: string } {
  if (commercePlan().effective === "single-store") return { finishIn: "na nossa loja online", linkLabel: "Loja online", url: LEGACY_STORE_URLS.sul };
  return { finishIn: `na loja Use ${REGIONS[region].name}`, linkLabel: `Loja Use ${REGIONS[region].name}`, url: LEGACY_STORE_URLS[region] };
}
export const regionsOfStore = (store: CommerceStoreKey): RegionSlug[] => regionsOfStoreIn(commercePlan().effective, store);
export const cartRegionFor = (region: RegionSlug): RegionSlug => cartRegionIn(commercePlan().effective, region);
export const servedDataDir = (): string => commercePlan().dataDir;
