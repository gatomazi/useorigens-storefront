/**
 * A slot for a heavy cache that must exist ONCE per server process.
 *
 * The bundler can compile one source file into more than one module graph (the server-component graph and the SSR graph each load their own copy),
 * and a module-level `let cache` then exists once per copy: with the production data (176 thousand products) the catalog snapshot, the garment
 * index and the search index were each parsed and kept twice (about 125 MB + 125 MB of live heap for the catalog alone, measured with the V8
 * sampling profiler: `readSnapshotSync` showed up under two different chunks after a single request to /sul). The slot lives on `globalThis`, so
 * every copy of the module reads and fills the same one.
 *
 * Production only: in dev and in the tests the slot is private to the module, so a code change (or `vi.resetModules()`) never meets a cache built
 * by the old code. Call it ONCE, at module scope.
 */
export type ProcessSlot<T> = { value: T | null };

type Slots = Map<string, ProcessSlot<unknown>>;

export function processSlot<T>(name: string): ProcessSlot<T> {
  if (process.env.NODE_ENV !== "production") return { value: null };
  const g = globalThis as { __origensProcessSlots?: Slots };
  const slots = (g.__origensProcessSlots ??= new Map());
  let slot = slots.get(name);
  if (!slot) slots.set(name, (slot = { value: null }));
  return slot as ProcessSlot<T>;
}
