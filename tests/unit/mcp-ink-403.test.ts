import { afterEach, describe, expect, test, vi } from "vitest";
import { McpToolError } from "@/lib/mcp/errors";
import { inkCall, newBudget } from "@/lib/mcp/ink-live";

/**
 * A 403 from INK is not always "the credential lacks a scope": since 2026-11-03 INK answers 403 to every product create/edit/copy through
 * the API ("criação e edição de produtos pela API temporariamente desativadas"), with a VALID write token. The MCP has to say what INK said.
 * One store per case: the 1 s pacing is per store, so the cases do not wait on each other.
 */
const BLOCK = "A criação e a edição de produtos pela API estão temporariamente desativadas";

function stubInk(status: number, body: unknown) {
  const fetchFn = vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}

async function failure(p: Promise<unknown>): Promise<McpToolError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof McpToolError) return e;
    throw e;
  }
  throw new Error("expected a McpToolError");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("INK 403", () => {
  test("a 403 that INK explains (product edits turned off) is INK's text, not a scope guess, and is sent once", async () => {
    vi.stubEnv("INK_WRITE_TOKEN_SUL", "write-token");
    const fetchFn = stubInk(403, { error: "forbidden", message: BLOCK });
    const err = await failure(inkCall("use-sul", "/v1/stores/products/1", newBudget(), { method: "PATCH", body: { price: "99.90" }, idempotencyKey: "k1" }));
    expect(err.code).toBe("INK_REJECTED");
    expect(err.httpStatus).toBe(403);
    expect(err.message).toContain("403");
    expect(err.message).toContain(BLOCK);
    expect(err.message).not.toMatch(/escopo/);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  test("a 403 with no explanation stays the scope guess, and still carries the status", async () => {
    vi.stubEnv("INK_WRITE_TOKEN_NORTE", "write-token");
    stubInk(403, {});
    const err = await failure(inkCall("use-norte", "/v1/stores/products/1", newBudget(), { method: "PATCH", body: {}, idempotencyKey: "k2" }));
    expect(err.code).toBe("MISSING_SCOPE");
    expect(err.httpStatus).toBe(403);
    expect(err.message).toMatch(/escopo/);
  });

  test("a 403 whose body is not JSON is the scope guess too", async () => {
    vi.stubEnv("INK_TOKEN_CENTRO", "read-token");
    stubInk(403, "Forbidden");
    const err = await failure(inkCall("use-centro", "/v1/stores/exchanges", newBudget(), {}));
    expect(err.code).toBe("MISSING_SCOPE");
  });

  test("a 422 keeps its own code and carries no 403 status", async () => {
    vi.stubEnv("INK_WRITE_TOKEN_SUL", "write-token");
    stubInk(422, { error: "invalid", errors: ["Produto de destino é de outro tipo de produto."] });
    const err = await failure(inkCall("use-sul", "/v1/stores/orders/9", newBudget(), { method: "PATCH", body: { items: [] }, idempotencyKey: "k3" }));
    expect(err.code).toBe("INK_REJECTED");
    expect(err.httpStatus).toBeUndefined();
    expect(err.message).toContain("outro tipo de produto");
  });
});
