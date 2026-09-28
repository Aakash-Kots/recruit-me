// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Never stored: RFC 6750's error codes, which an MCP host reads off the challenge
// to decide between re-authorizing and asking for a wider scope.
/** The bearer-token errors a refused workspace MCP request names. */
export enum WorkspaceMcpAuthError {
  InvalidToken = "invalid_token",
  InsufficientScope = "insufficient_scope",
}
