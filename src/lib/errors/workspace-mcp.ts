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
