/**
 * Stable error codes of the Use Origens MCP tools. A tool failure is returned as a tool result with `isError: true` and this code in its
 * body (the MCP way: the model reads it and can react), never as an HTTP error; transport and authentication errors keep their HTTP status
 * in the route (src/app/api/mcp/route.ts).
 */
export type McpErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "MISSING_SCOPE"
  | "MISSING_CREDENTIAL"
  | "RATE_LIMITED"
  | "UPSTREAM_UNAVAILABLE"
  | "INCOMPLETE_COVERAGE"
  | "CATALOG_UNAVAILABLE"
  /** A confirmation code that is unknown, expired, already used, of another account — or a state that changed since the preview. */
  | "CONFLICT"
  /** INK refused a request and said why (its own validation, 422; or a 403 block with a message, like product edits turned off): nothing was changed by that request. */
  | "INK_REJECTED";

export class McpToolError extends Error {
  constructor(
    readonly code: McpErrorCode,
    message: string,
    /** The HTTP status INK answered with, when the error is INK's refusal: lets a batch stop on a refusal that every item would repeat (403). */
    readonly httpStatus?: number,
  ) {
    super(message);
    this.name = "McpToolError";
  }
}
