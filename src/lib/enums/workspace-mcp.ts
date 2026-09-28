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
