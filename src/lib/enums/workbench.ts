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

// Mirrors the `worktree_status` pgEnum in schema.ts.
/** Whether a worktree row is still one the daemon should materialize. */
export enum WorktreeStatus {
  Active = "active",
  Deleted = "deleted",
}

// A literal, never a prefixed string: zod rejects a non-literal discriminator,
// so the parameterized part of a channel travels beside it as `channelId`.
/** The multiplexed streams of the browser-to-daemon socket. */
export enum WorkbenchChannel {
  Control = "control",
  Terminal = "terminal",
  Agent = "agent",
  Fs = "fs",
}

/** How far the daemon has got turning an empty sandbox into a working clone. */
export enum WorkbenchBootstrapStage {
  Cloning = "cloning",
  ConfiguringGit = "configuring_git",
  CreatingWorktrees = "creating_worktrees",
  Ready = "ready",
  Failed = "failed",
}

/** What the browser's socket is doing, as the shell renders it. */
export enum WorkbenchConnectionStatus {
  Idle = "idle",
  Connecting = "connecting",
  Connected = "connected",
  Reconnecting = "reconnecting",
  Failed = "failed",
}

/** Daemon-to-browser frames on the `control` channel. */
export enum ControlServerFrameKind {
  BootstrapProgress = "bootstrap_progress",
  Status = "status",
  ReplayGap = "replay_gap",
  Error = "error",
}

/** Browser-to-daemon frames on the `control` channel. */
export enum ControlClientFrameKind {
  Attach = "attach",
  Heartbeat = "heartbeat",
}

/** Every transition the workbench store folds through its reducers. */
export enum WorkbenchDispatchKind {
  SocketConnecting = "socket_connecting",
  SocketOpened = "socket_opened",
  SocketClosed = "socket_closed",
  ServerFrame = "server_frame",
  WorktreeActivated = "worktree_activated",
  TerminalOpenSent = "terminal_open_sent",
  TerminalViewed = "terminal_viewed",
  TerminalRestartRequested = "terminal_restart_requested",
}

/** Daemon-to-browser frames on the `terminal` channel. */
export enum TerminalServerFrameKind {
  Output = "output",
  Truncated = "truncated",
  Exit = "exit",
  Closed = "closed",
}

/** Browser-to-daemon frames on the `terminal` channel. */
export enum TerminalClientFrameKind {
  Open = "open",
  Input = "input",
  Resize = "resize",
  Close = "close",
}

// `not_ready` is the one a client retries: bootstrap has not handed the daemon
// the worktree paths yet, not that this worktree will never have a shell.
/** Why a `terminal` channel has no live shell behind it. */
export enum TerminalClosedReason {
  NotReady = "not_ready",
  WorktreeUnknown = "worktree_unknown",
  SpawnFailed = "spawn_failed",
}

// `open` in flight and `open` established are one state on purpose: nothing
// renders the difference, and a shell at a prompt never proves liveness anyway.
/** What one worktree's PTY is doing, as the drawer renders it. */
export enum WorkbenchPtyStatus {
  Idle = "idle",
  Open = "open",
  Exited = "exited",
  Closed = "closed",
}

/** Whether the terminal drawer can host a shell yet. */
export enum WorkbenchTerminalDrawerStatus {
  Preparing = "preparing",
  Ready = "ready",
}
