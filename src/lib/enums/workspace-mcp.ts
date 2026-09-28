// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** OAuth scopes an MCP host can request when it connects to a workspace. */
export enum WorkspaceMcpScope {
  /** Read roles, candidates, assessments and their evidence; nothing is written. */
  Read = "workspace:read",
  /** Issue a refresh token so the host stays connected past the access token's life. */
  OfflineAccess = "offline_access",
}

/** The answer a person gives on an OAuth connection page, tracked while it is in flight. */
export enum OAuthDecision {
  Allow = "allow",
  Deny = "deny",
}

// DB-backed: mirror of the `workspace_mcp_tool_call_status` pgEnum in schema.ts.
/** How one workspace MCP tool call ended, as its access-log row records it. */
export enum WorkspaceMcpToolCallStatus {
  Ok = "ok",
  Error = "error",
  RateLimited = "rate_limited",
}
