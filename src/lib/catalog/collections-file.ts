import "server-only";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { catalogSnapshotDir } from "../config/env";
import { processSlot } from "../process-slot";
import { servedDataDir } from "./commerce-mode";
import type { CommerceStoreKey } from "../geo/regions";
import { EMPTY_COLLECTIONS, normalizeCollectionsSnapshot, type CollectionRecord, type CollectionsSnapshot, type StoreCollections } from "./collections";

/** Next to the catalog snapshot, in its own file: the catalog format is untouched, and deleting this file restores today's behaviour. */
export function collectionsPath(dir: string = catalogSnapshotDir()): string {
  return path.join(dir, "collections-snapshot.json");
}

/** The collections the storefront serves: those of the effective commerce mode's data set (commerce-mode.ts). The syncs keep `collectionsPath()`. */
export const servedCollectionsPath = (): string => collectionsPath(servedDataDir());

/**
 * Missing, unreadable or invalid file ⇒ "no collections" (never throws, never breaks a page). The previous (v1) format is read and
 * migrated in memory with `needsResync` flags; nothing is rewritten by a read.
 */
export function readCollectionsFile(filePath: string = collectionsPath()): { snapshot: CollectionsSnapshot; mtimeMs: number } {
  try {
    const mtimeMs = statSync(filePath).mtimeMs;
    const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
    return { snapshot: normalizeCollectionsSnapshot(parsed) ?? EMPTY_COLLECTIONS, mtimeMs };
  } catch {
    return { snapshot: EMPTY_COLLECTIONS, mtimeMs: 0 };
  }
}

/** Atomic (temp + rename) like the catalog snapshot: a reader never sees a half-written file. */
export async function writeCollectionsFile(snapshot: CollectionsSnapshot, filePath: string = collectionsPath()): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(snapshot));
  await rename(tmp, filePath);
}

// A process slot (process-slot.ts): one copy of the snapshot per process, not one per module graph.
const collectionsSlot = processSlot<{ mtimeMs: number; filePath: string; snapshot: CollectionsSnapshot }>("collections");

/** Cached by mtime, like `getCatalog()`. Readers default to the SERVED data set. */
export function getCollections(filePath: string = servedCollectionsPath()): CollectionsSnapshot {
  let mtimeMs = 0;
  try {
    mtimeMs = statSync(filePath).mtimeMs;
  } catch {
    /* absent */
  }
  const known = collectionsSlot.value;
  if (known && known.filePath === filePath && known.mtimeMs === mtimeMs) return known.snapshot;
  const { snapshot } = readCollectionsFile(filePath);
  collectionsSlot.value = { mtimeMs, filePath, snapshot };
  return snapshot;
}

export function getStoreCollections(store: CommerceStoreKey, filePath?: string): StoreCollections | null {
  return getCollections(filePath).stores[store] ?? null;
}

export function findCollection(store: CommerceStoreKey, collectionId: number, filePath?: string): CollectionRecord | null {
  return getStoreCollections(store, filePath)?.collections.find((c) => c.id === collectionId) ?? null;
}
