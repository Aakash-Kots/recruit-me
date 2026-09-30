// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Deliberately import-free: src/middleware.ts runs on the Edge runtime and may
// not pull anything that reaches a Node built-in.
/** Application route paths referenced by links, redirects, and OAuth callbacks. */
export enum AppRoute {
  Landing = "/",
  Login = "/login",
  Signup = "/signup",
  Dashboard = "/dashboard",
  /** The one-time intent picker, and the default post-auth destination that routes by intent. */
  Welcome = "/welcome",
  /** Resume management tab, gated by the same protected Dashboard prefix. */
  Resume = "/dashboard/resume",
  /** Resume analyse-and-revise flow, nested under the Resume tab. */
  ResumeRevise = "/dashboard/resume/revise",
  /** GitHub connection tab, and where the OAuth callback lands. */
  Github = "/dashboard/github",
  /** Assessments a workspace has issued to this candidate. */
  Assessments = "/dashboard/assessments",
  /** Where a candidate connects Claude Code and controls what it has captured. */
  AgenticProfile = "/dashboard/agentic-profile",
  /** Dev-only walkthrough of a timed assessment, candidate side, on hardcoded data. */
  TimedAssessmentDemo = "/dashboard/assessments/timed-demo",
  // Workspace pages live under /org/[orgSlug], which no enum can spell; the
  // helpers in src/lib/helpers/routes/build-org-route.ts build those.
  /** Business workspaces; the bare root only redirects to one of them. */
  OrgRoot = "/org",
  /** Where a business user creates their first (or next) workspace. */
  OrgNew = "/org/new",
  /** Prefix of open join links, which carry a token as their last segment. */
  OrgJoin = "/org/join",
  /** Prefix of email-bound invitation pages, keyed by the invitation id. */
  OrgInvitations = "/org/invitations",
  /** Prefix of a new workspace's full-screen setup steps, keyed by slug then step. */
  OrgOnboarding = "/org/onboarding",
  // Platform staff, not workspace members. The cookie gate below only proves a
  // session; requirePlatformAdmin in the layout is the authorization.
  /** Platform-admin area, invisible to everyone without the admin role. */
  Admin = "/admin",
  /** Where an admin pastes GitHub logins and reads past batches. */
  AdminImports = "/admin/imports",
  // A Next route handler rather than a Hono one: the session cookie is
  // host-scoped to the web app, and EventSource cannot carry a bearer token.
  /** Server-Sent Events endpoint the search terminal streams a run from. */
  SearchStream = "/api/search/stream",
  // A Next route handler for the same reason: sendBeacon cannot carry a bearer token.
  /** Where the workbench posts the candidate's browser session events. */
  WorkbenchTelemetry = "/api/workbench/telemetry",
  // A Next route handler for the same reason as SearchStream: the session cookie.
  /** Prefix of the per-assessment endpoints, such as the provisioning progress stream. */
  AssessmentsApi = "/api/assessments",
  // A Next route handler for the same reason as SearchStream: the session cookie.
  /** Prefix of the per-eval-run endpoints, such as a code review's live progress stream. */
  EvalRunsApi = "/api/eval-runs",
  // The OAuth provider redirects to these while an MCP host such as Claude Code
  // connects to a workspace; each carries the provider's signed authorize query.
  /** Hands a signed-out visitor to the login page, then back into authorize. */
  OAuthSignIn = "/oauth/sign-in",
  /** Prefix of the path that replays an authorize request after sign-in. */
  OAuthResume = "/oauth/resume",
  /** Where the visitor picks which workspace the connection may read. */
  OAuthWorkspace = "/oauth/workspace",
  /** Where the visitor approves or denies the connection. */
  OAuthConsent = "/oauth/consent",
}
