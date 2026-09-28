import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** An MCP authorization reached consent without a workspace picked for it. */
export class WorkspaceMcpWorkspaceNotSelectedError extends AppError {
  constructor(message = "Pick a workspace to connect before approving access") {
    super("WORKSPACE_MCP_WORKSPACE_NOT_SELECTED", message);
  }
}

// The plugin throws its own APIError; this carries the refusal across the
// action boundary as a typed domain error.
/** Better Auth refused to record the workspace picked for an MCP connection. */
export class WorkspaceMcpWorkspaceSelectionError extends AppError {
  constructor(message = "That workspace could not be selected; try again") {
    super("WORKSPACE_MCP_WORKSPACE_SELECTION_FAILED", message);
  }
}

// Raised after the JWT itself verified: the member left the workspace or the
// consent was revoked, so the host must sign in again.
/** An MCP access token whose membership or consent no longer stands. */
export class WorkspaceMcpGrantRevokedError extends AppError {
  constructor(message = "This connection to the workspace was revoked; reconnect to continue") {
    super("WORKSPACE_MCP_GRANT_REVOKED", message);
  }
}

/** A connected app that is not in this workspace, or was already revoked. */
export class WorkspaceMcpConnectionNotFoundError extends AppError {
  constructor(message = "That connection is not in this workspace; it may already be revoked") {
    super("WORKSPACE_MCP_CONNECTION_NOT_FOUND", message);
  }
}

/** A workspace MCP tool result too large to return whole. */
export class WorkspaceMcpResultTooLargeError extends AppError {
  constructor(maxChars: number) {
    super(
      "WORKSPACE_MCP_RESULT_TOO_LARGE",
      `The result is over ${maxChars} characters. Narrow it: pass a smaller limit, page with the cursor, or ask about fewer ids.`,
    );
  }
}

/** A workspace MCP tool call refused because a rate limit is spent. */
export class WorkspaceMcpRateLimitedError extends AppError {
  constructor(limit: number, windowSeconds: number, secondsUntilReset: number) {
    super(
      "WORKSPACE_MCP_RATE_LIMITED",
      `Rate limit reached: ${limit} tool calls per ${windowSeconds / 60} minutes. Try again in ${secondsUntilReset} seconds.`,
    );
  }
}
