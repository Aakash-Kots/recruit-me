// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `sandbox_provider` pgEnum in schema.ts.
/** Which cloud sandbox host a sandbox row lives on. */
export enum SandboxProviderKind {
  E2b = "e2b",
}

// Mirrors the `workbench_sandbox_status` pgEnum in schema.ts.
/** The persisted lifecycle of one sandbox; `creating`, `running`, and `paused` are live. */
export enum WorkbenchSandboxStatus {
  Creating = "creating",
  Running = "running",
  Paused = "paused",
  Terminated = "terminated",
  Failed = "failed",
}

// Mirrors the `sandbox_termination_reason` pgEnum in schema.ts.
/** Why a sandbox was terminated, for the row and for the session event that follows. */
export enum SandboxTerminationReason {
  AssessmentFrozen = "assessment_frozen",
  AssessmentClosed = "assessment_closed",
  ProviderGone = "provider_gone",
}

// A runtime probe of the provider, distinct from the persisted status: the two
// can disagree, and reconciling them is what the open path does.
/** What the provider reports for a sandbox id right now. */
export enum SandboxRuntimeState {
  Running = "running",
  Paused = "paused",
  Gone = "gone",
}

/** What opening a workbench must do, chosen from the live sandbox row under the assessment lock. */
export enum OpenWorkbenchPlan {
  Create = "create",
  RecreateStale = "recreate_stale",
  Report = "report",
  Resume = "resume",
  Verify = "verify",
}

/** The collapsible panes of the workbench shell. */
export enum WorkbenchPane {
  WorktreeRail = "worktree_rail",
  Terminal = "terminal",
  DiffPanel = "diff_panel",
}
