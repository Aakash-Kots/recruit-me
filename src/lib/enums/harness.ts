// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** What a harness HMAC token authorizes: pushing telemetry, or exchanging for a push token at setup. */
export enum HarnessTokenPurpose {
  Push = "push",
  Setup = "setup",
}

/** The Claude Code hook events the harness endpoint maps into telemetry. */
export enum ClaudeHookEventName {
  SessionStart = "SessionStart",
  UserPromptSubmit = "UserPromptSubmit",
  PostToolUse = "PostToolUse",
  PostToolUseFailure = "PostToolUseFailure",
  Stop = "Stop",
  StopFailure = "StopFailure",
  SessionEnd = "SessionEnd",
}

/** How a Claude Code session came to exist, from the `SessionStart.source` field. */
export enum ClaudeSessionStartSource {
  Startup = "startup",
  Resume = "resume",
  Clear = "clear",
  Compact = "compact",
  Fork = "fork",
}

/** The `StopFailure.error_type` values the mapper classifies; unknown values fall through to an execution error. */
export enum ClaudeStopFailureKind {
  RateLimit = "rate_limit",
  AuthenticationFailed = "authentication_failed",
  OauthOrgNotAllowed = "oauth_org_not_allowed",
  AccountOnHold = "account_on_hold",
  BillingError = "billing_error",
  CloudCredentialError = "cloud_credential_error",
}

/** Which transport the setup script writes hooks for: a synchronous http POST, or a `curl` command hook. */
export enum HarnessHookTransport {
  Http = "http",
  Command = "command",
}

/** The URL path segment a harness's hook and setup routes live under; Copilot shares Claude Code's. */
export enum HarnessRouteSegment {
  ClaudeCode = "claude-code",
}
