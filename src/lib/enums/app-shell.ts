// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Which side of the product the sidebar shell frames. */
export enum AppShellContext {
  Candidate = "candidate",
  Workspace = "workspace",
}

/** How a nav item decides it owns the current pathname. */
export enum AppNavMatch {
  Exact = "exact",
  Prefix = "prefix",
}

// Icons are functions and cannot cross the server/client boundary, so nav
// config carries this key and the client sidebar maps it to a Phosphor icon.
/** The icon a sidebar nav item shows. */
export enum AppNavIcon {
  Overview = "overview",
  Candidates = "candidates",
  Github = "github",
  Resume = "resume",
  Assessments = "assessments",
  AgenticProfile = "agentic-profile",
  Roles = "roles",
  Search = "search",
  Settings = "settings",
}

/** Whether the workspace sidebar lists every section or only those the workspace has earned. */
export enum NavVisibilityMode {
  All = "all",
  Progressive = "progressive",
}
