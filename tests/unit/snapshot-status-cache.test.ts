import { mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { snapshotStatus } from "@/lib/catalog/snapshot-file";

// The proxy asks for the status on every page request: it must not parse the whole snapshot (100 MB in production) each time.
let dir: string;
let file: string;
const snapshot = (count: number) => JSON.stringify({ version: 1, stores: { "use-sul": { syncedAt: "2026-12-04T00:00:00.000Z", productCount: count, bindings: [], merch: [] } } });

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "snapshot-status-"));
  file = path.join(dir, "catalog-snapshot.json");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("snapshotStatus: o resumo é lido uma vez por mudança do arquivo", () => {
  test("com o mesmo mtime e tamanho o arquivo não é relido; mudou o mtime, é relido", () => {
    const stamp = new Date("2026-12-04T00:00:00.000Z");
    writeFileSync(file, snapshot(111));
    utimesSync(file, stamp, stamp);
    const first = statSync(file);
    expect(snapshotStatus(file)).toMatchObject({ present: true, totalProducts: 111, stores: [{ storeKey: "use-sul", productCount: 111 }] });

    // Same size, other content, same mtime: only a cache keyed by (mtime, size) can still answer 111.
    writeFileSync(file, snapshot(222));
    utimesSync(file, stamp, stamp);
    expect(statSync(file).size).toBe(first.size);
    expect(snapshotStatus(file).totalProducts).toBe(111);

    const later = new Date(stamp.getTime() + 5000);
    utimesSync(file, later, later);
    expect(snapshotStatus(file).totalProducts).toBe(222);
  });

  test("um tamanho diferente também invalida; a idade segue andando e o chamador não altera o cache", () => {
    writeFileSync(file, snapshot(5));
    const a = snapshotStatus(file);
    a.stores[0].productCount = 999;
    expect(snapshotStatus(file).stores[0].productCount).toBe(5);

    writeFileSync(file, snapshot(1234567));
    expect(snapshotStatus(file).totalProducts).toBe(1234567);
    expect(snapshotStatus(file).ageMs).toBeGreaterThanOrEqual(0);
  });

  test("arquivo ausente: não presente, sem erro", () => {
    expect(snapshotStatus(path.join(dir, "nao-existe.json"))).toMatchObject({ present: false, totalProducts: 0, stores: [] });
  });
});
