import { afterEach, describe, expect, test, vi } from "vitest";

const slots = () => globalThis as { __origensProcessSlots?: unknown };

describe("processSlot: um cache pesado existe uma vez por processo, mesmo que o bundler carregue o arquivo em dois grafos", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    delete slots().__origensProcessSlots;
  });

  test("em produção, duas cópias do módulo enxergam o mesmo espaço", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const first = await import("@/lib/process-slot");
    vi.resetModules();
    const second = await import("@/lib/process-slot");
    expect(second).not.toBe(first);
    const a = first.processSlot<{ n: number }>("catalog");
    a.value = { n: 7 };
    expect(second.processSlot<{ n: number }>("catalog").value).toBe(a.value);
    expect(second.processSlot<number>("outro").value).toBeNull();
  });

  test("fora de produção cada módulo tem o seu: uma mudança de código nunca encontra um cache feito pelo código antigo", async () => {
    const first = await import("@/lib/process-slot");
    vi.resetModules();
    const second = await import("@/lib/process-slot");
    first.processSlot<number>("catalog").value = 1;
    expect(second.processSlot<number>("catalog").value).toBeNull();
    expect(slots().__origensProcessSlots).toBeUndefined();
  });
});
