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

// TS-only: how a resolved dashboard's workbench mirror should render, not a
// stored column. `Available` carries the metrics; the other two carry nothing.
/** Whether an assessment's workbench signals are shown, withheld, or absent. */
export enum WorkbenchDisclosureKind {
  Available = "available",
  PendingSubmission = "pending_submission",
  NoActivity = "no_activity",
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

// TS-only client state: `active`/`deleted` is the durable truth, materialization
// is per-sandbox and transient, so it is never a column.
/** How far the daemon has got materializing a worktree, as the rail renders it. */
export enum WorktreeLifecycle {
  Pending = "pending",
  Materializing = "materializing",
  Ready = "ready",
  Failed = "failed",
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

// `worktree_git_status` is distinct from `status`: the latter carries the worktree
// list (existence), the former the per-worktree git ahead/behind/dirty indicators.
/** Daemon-to-browser frames on the `control` channel. */
export enum ControlServerFrameKind {
  BootstrapProgress = "bootstrap_progress",
  Status = "status",
  ReplayGap = "replay_gap",
  Error = "error",
  AgentCredentialChanged = "agent_credential_changed",
  WorktreeMaterialized = "worktree_materialized",
  WorktreeMaterializeFailed = "worktree_materialize_failed",
  WorktreeRemoved = "worktree_removed",
  WorktreeRemoveBlocked = "worktree_remove_blocked",
  WorktreeGitStatus = "worktree_git_status",
  WorktreeSafety = "worktree_safety",
  Ports = "ports",
}

// TS-only: validated inside a jsonb session-event payload and a control frame,
// never stored as its own column, so it needs no pgEnum.
/** Which interfaces a listening dev server bound, as the port watcher reads them. */
export enum PreviewBindScope {
  Loopback = "loopback",
  AllInterfaces = "all_interfaces",
}

/** What the port reducer reports happened to a port across a scan. */
export enum PreviewPortTransitionKind {
  Opened = "opened",
  Closed = "closed",
}

/** Browser-to-daemon request frames on the `fs` channel; each expects one response. */
export enum FsClientFrameKind {
  ListFiles = "list_files",
  ReadFile = "read_file",
  WriteFile = "write_file",
  DiffSummary = "diff_summary",
  ReadFileAtRef = "read_file_at_ref",
}

// The five response kinds echo `requestId`; `files_changed` is server-initiated
// and carries `seq` like every other unsolicited frame.
/** Daemon-to-browser frames on the `fs` channel. */
export enum FsServerFrameKind {
  FilesListed = "files_listed",
  FileRead = "file_read",
  FileWritten = "file_written",
  DiffSummarized = "diff_summarized",
  FileAtRefRead = "file_at_ref_read",
  FilesChanged = "files_changed",
}

// The daemon's best attribution, never proof: an agent edit is a change seen
// while a turn runs in that worktree, everything else is terminal-or-other.
/** Why the fs watcher thinks a set of paths changed under the worktree. */
export enum FileChangeReason {
  AgentEdit = "agent_edit",
  TerminalOrOther = "terminal_or_other",
}

/** How one file changed against the diff baseline. */
export enum DiffFileStatus {
  Added = "added",
  Modified = "modified",
  Deleted = "deleted",
  Renamed = "renamed",
}

/** Browser-to-daemon frames on the `control` channel. */
export enum ControlClientFrameKind {
  Attach = "attach",
  Heartbeat = "heartbeat",
  ClaudeConnectStart = "claude_connect_start",
  ClaudeDisconnect = "claude_disconnect",
  WorktreeMaterialize = "worktree_materialize",
  WorktreeRemove = "worktree_remove",
  WorktreeStatusRequest = "worktree_status_request",
}

/** Every transition the workbench store folds through its reducers. */
export enum WorkbenchDispatchKind {
  SocketConnecting = "socket_connecting",
  SocketOpened = "socket_opened",
  SocketClosed = "socket_closed",
  ServerFrame = "server_frame",
  WorktreeActivated = "worktree_activated",
  WorktreeCreateRequested = "worktree_create_requested",
  WorktreeCreateSucceeded = "worktree_create_succeeded",
  WorktreeCreateFailed = "worktree_create_failed",
  WorktreeRenamed = "worktree_renamed",
  WorktreeRemoved = "worktree_removed",
  TerminalOpenSent = "terminal_open_sent",
  TerminalViewed = "terminal_viewed",
  TerminalRestartRequested = "terminal_restart_requested",
  /** Wraps a `WorkbenchTabsDispatch`, which only the tab slice unwraps. */
  Tabs = "tabs",
  /** Wraps an `EditorBuffersDispatch`, which only the editor slice unwraps. */
  EditorBuffers = "editor_buffers",
  /** Wraps a `WorkbenchDiffDispatch`, which only the diff slice unwraps. */
  Diff = "diff",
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

// Mirrors the `assessment_session_event_kind` pgEnum in schema.ts.
/** Everything a workbench session records, grouped by the edge that emits it. */
export enum AssessmentSessionEventKind {
  // server
  SandboxCreated = "sandbox_created",
  SandboxResumed = "sandbox_resumed",
  SandboxPaused = "sandbox_paused",
  SandboxTerminated = "sandbox_terminated",
  // daemon
  SandboxBooted = "sandbox_booted",
  TerminalCommandExecuted = "terminal_command_executed",
  BranchPushed = "branch_pushed",
  AgentCredentialConnected = "agent_credential_connected",
  AgentSessionStarted = "agent_session_started",
  AgentSessionClosed = "agent_session_closed",
  PromptSubmitted = "prompt_submitted",
  AgentTurnCompleted = "agent_turn_completed",
  AgentTurnInterrupted = "agent_turn_interrupted",
  AgentTurnFailed = "agent_turn_failed",
  AgentToolUsed = "agent_tool_used",
  WorktreeCreated = "worktree_created",
  WorktreeDeleted = "worktree_deleted",
  FileSaved = "file_saved",
  PreviewPortOpened = "preview_port_opened",
  PreviewPortClosed = "preview_port_closed",
  // harness
  ContextCompacted = "context_compacted",
  AgentCommandExpanded = "agent_command_expanded",
  AgentPermissionRequested = "agent_permission_requested",
  AgentPermissionDenied = "agent_permission_denied",
  AgentToolBatchCompleted = "agent_tool_batch_completed",
  AgentNotification = "agent_notification",
  AgentInstructionsLoaded = "agent_instructions_loaded",
  AgentConfigChanged = "agent_config_changed",
  AgentModelSwitched = "agent_model_switched",
  AgentCwdChanged = "agent_cwd_changed",
  AgentTaskCreated = "agent_task_created",
  AgentTaskCompleted = "agent_task_completed",
  // browser
  WorkbenchOpened = "workbench_opened",
  WorkbenchHeartbeat = "workbench_heartbeat",
  VisibilityChanged = "visibility_changed",
  IdleStarted = "idle_started",
  IdleEnded = "idle_ended",
  PanelToggled = "panel_toggled",
  TerminalToggled = "terminal_toggled",
  TabSwitched = "tab_switched",
  WorktreeSwitched = "worktree_switched",
  FileOpened = "file_opened",
  DiffPanelDwell = "diff_panel_dwell",
  DiffFileViewed = "diff_file_viewed",
  PreviewOpened = "preview_opened",
}

// Mirrors the `session_event_source` pgEnum in schema.ts.
/** Which edge a session event arrived through, stamped by that edge and never by the client. */
export enum SessionEventSource {
  Browser = "browser",
  Daemon = "daemon",
  Server = "server",
  Harness = "harness",
}

// Mirrors the `agent_provider` pgEnum in schema.ts.
/** Which coding agent a candidate connected. */
export enum AgentProviderKind {
  ClaudeCode = "claude_code",
  Copilot = "copilot",
}

// Mirrors the `agent_credential_status` pgEnum in schema.ts.
/** The lifecycle of a candidate's stored agent credential. */
export enum AgentCredentialStatus {
  Active = "active",
  Revoked = "revoked",
  Invalid = "invalid",
}

/** Why an agent turn ended without completing. */
export enum AgentTurnErrorKind {
  CredentialInvalid = "credential_invalid",
  RateLimited = "rate_limited",
  TurnLimit = "turn_limit",
  ProviderCrashed = "provider_crashed",
  ExecutionError = "execution_error",
  Unknown = "unknown",
}

// Mirrors the `agent_session_status` pgEnum in schema.ts.
/** The lifecycle of one agent conversation. */
export enum AgentSessionStatus {
  Idle = "idle",
  Running = "running",
  Interrupted = "interrupted",
  Errored = "errored",
  Closed = "closed",
}

// Mirrors the `agent_message_role` pgEnum in schema.ts.
/** Who authored a persisted transcript row. */
export enum AgentMessageRole {
  User = "user",
  Assistant = "assistant",
  Tool = "tool",
  System = "system",
}

// Mirrors the `prompt_score_status` pgEnum in schema.ts.
/** Where a prompt's advisory quality score is in its lifecycle. */
export enum PromptScoreStatus {
  Pending = "pending",
  Scored = "scored",
  Failed = "failed",
}

/** Whether a transcript list is the candidate's live chat or a stored replay. */
export enum AgentMessageListMode {
  Live = "live",
  ReadOnly = "readonly",
}

/** One provider-neutral event the daemon streams over the agent channel. */
export enum AgentStreamEventKind {
  SessionInit = "session_init",
  AssistantDelta = "assistant_delta",
  AssistantMessage = "assistant_message",
  ToolUse = "tool_use",
  ToolResult = "tool_result",
  TurnResult = "turn_result",
  AgentError = "agent_error",
}

/** The normalized kind of one durable transcript row. */
export enum AgentTranscriptEntryKind {
  UserPrompt = "user_prompt",
  AssistantText = "assistant_text",
  ToolUse = "tool_use",
  ToolResult = "tool_result",
  TurnResult = "turn_result",
  SystemNote = "system_note",
}

/** How an agent turn resolved. */
export enum AgentTurnOutcome {
  Completed = "completed",
  Interrupted = "interrupted",
  Failed = "failed",
}

/** A persisted system note kind (render-only notes live in 06c's AgentSystemNoteView). */
export enum AgentSystemNoteKind {
  SandboxRecreated = "sandbox_recreated",
  RedactedOnDevice = "redacted_on_device",
  ContextCompacted = "context_compacted",
}

/** Which edge of a compaction a `context_compacted` event records. */
export enum ContextCompactionPhase {
  Started = "started",
  Completed = "completed",
}

/** The supervisor frames the daemon sends beside the seven stream kinds. */
export enum AgentServerFrameKind {
  PromptAccepted = "prompt_accepted",
  TurnState = "turn_state",
  DriverChanged = "driver_changed",
}

/** The commands a driving browser sends on the agent channel. */
export enum AgentClientFrameKind {
  Prompt = "prompt",
  Interrupt = "interrupt",
  Close = "close",
}

// Mirrors the codes of the matching AppError classes in `src/lib/errors/workbench.ts`;
// the daemon and the browser both read this enum so neither carries its own literals.
/** The codes a control `error` frame carries for an agent command that was refused. */
export enum WorkbenchErrorCode {
  AgentSessionNotFound = "AGENT_SESSION_NOT_FOUND",
  AgentSessionBusy = "AGENT_SESSION_BUSY",
  AgentCredentialMissing = "AGENT_CREDENTIAL_MISSING",
  WorkbenchNotDriver = "WORKBENCH_NOT_DRIVER",
  WorktreeLimitReached = "WORKTREE_LIMIT_REACHED",
  WorktreeDefaultProtected = "WORKTREE_DEFAULT_PROTECTED",
  WorktreeNotFound = "WORKTREE_NOT_FOUND",
  WorktreeNotMaterialized = "WORKTREE_NOT_MATERIALIZED",
  FsPathInvalid = "FS_PATH_INVALID",
  FsFileTooLarge = "FS_FILE_TOO_LARGE",
  FsFileBinary = "FS_FILE_BINARY",
  FsFileNotFound = "FS_FILE_NOT_FOUND",
  FsWriteConflict = "FS_WRITE_CONFLICT",
}

// A turn_result is not one of these: it resolves a turn rather than being said in
// the transcript, so it lands as a status change plus, where it went wrong, a note.
/** What one rendered chat message is. */
export enum AgentMessageKind {
  UserPrompt = "user_prompt",
  AgentText = "agent_text",
  ToolUse = "tool_use",
  SystemNote = "system_note",
}

/** How one tool call ended, or that it has not. */
export enum ToolUseStatus {
  Running = "running",
  Succeeded = "succeeded",
  Failed = "failed",
  Interrupted = "interrupted",
}

/** A note the chat shows between messages; the render-only half of AgentSystemNoteKind. */
export enum AgentSystemNoteViewKind {
  TurnInterrupted = "turn_interrupted",
  TurnFailed = "turn_failed",
  SandboxRecreated = "sandbox_recreated",
  RedactedOnDevice = "redacted_on_device",
  ContextCompacted = "context_compacted",
}

/** Where a click-driven panel is between "never asked" and "showing a page". */
export enum WorkbenchLazyPanelStatus {
  Idle = "idle",
  Loading = "loading",
  Loaded = "loaded",
  Failed = "failed",
}

/** How far back one session's transcript has been paged. */
export enum AgentHistoryStatus {
  Idle = "idle",
  Loading = "loading",
  Complete = "complete",
  Failed = "failed",
}

/** Every transition the agent sessions store folds. */
export enum AgentSessionDispatchKind {
  ServerFrame = "server_frame",
  SessionsHydrated = "sessions_hydrated",
  SessionCreated = "session_created",
  SessionRekeyed = "session_rekeyed",
  SessionDiscarded = "session_discarded",
  SessionViewed = "session_viewed",
  PromptSent = "prompt_sent",
  InterruptSent = "interrupt_sent",
  DraftChanged = "draft_changed",
  DraftPasted = "draft_pasted",
  HistoryRequested = "history_requested",
  HistoryLoaded = "history_loaded",
  HistoryFailed = "history_failed",
}

// Its own vocabulary rather than more `WorkbenchDispatchKind` members: no other
// slice acts on a tab, so the four reducers beside it skip one case, not six.
/** Every transition the tab slice of the workbench store folds. */
export enum WorkbenchTabsDispatchKind {
  Opened = "opened",
  Activated = "activated",
  Closed = "closed",
  Rekeyed = "rekeyed",
  Hydrated = "hydrated",
  /** Opens or focuses a file tab, which carries a path rather than a session id. */
  FileOpened = "file_opened",
}

/** How far one open file's editable buffer has got loading. */
export enum EditorBufferLoadStatus {
  Loading = "loading",
  Loaded = "loaded",
  Error = "error",
}

/** Every transition the editor-buffers slice folds; wrapped in a `WorkbenchDispatch`. */
export enum EditorBuffersDispatchKind {
  Opened = "opened",
  Loaded = "loaded",
  LoadFailed = "load_failed",
  Edited = "edited",
  SaveStarted = "save_started",
  Saved = "saved",
  SaveConflicted = "save_conflicted",
  ExternalChanged = "external_changed",
  ConflictResolved = "conflict_resolved",
  Closed = "closed",
}

// One race, one resolution: a save-time FS_WRITE_CONFLICT and an on-disk change
// to a dirty buffer both offer these two.
/** Which side of a buffer conflict the candidate kept. */
export enum EditorConflictResolution {
  KeepMine = "keep_mine",
  TakeTheirs = "take_theirs",
}

/** How far the diff panel has got loading one worktree's summary. */
export enum DiffLoadStatus {
  Idle = "idle",
  Loading = "loading",
  Loaded = "loaded",
  Error = "error",
}

/** Every transition the diff slice folds; wrapped in a `WorkbenchDispatch`. */
export enum WorkbenchDiffDispatchKind {
  RefreshRequested = "refresh_requested",
  SummaryLoaded = "summary_loaded",
  SummaryFailed = "summary_failed",
  FileSelected = "file_selected",
  FilePairLoading = "file_pair_loading",
  FilePairLoaded = "file_pair_loaded",
  FilePairFailed = "file_pair_failed",
  PathsListed = "paths_listed",
}

/** The workbench region that held focus when a heartbeat was taken. */
export enum TelemetrySurface {
  Agent = "agent",
  Editor = "editor",
  Terminal = "terminal",
  DiffPanel = "diff_panel",
}

/** What made the diff panel recompute before the candidate looked at it. */
export enum DiffRefreshReason {
  TurnCompleted = "turn_completed",
  Manual = "manual",
  WorktreeSwitched = "worktree_switched",
  FileSaved = "file_saved",
}

/** The coarse category an agent tool call falls into. */
export enum WorkbenchToolKind {
  FileEdit = "file_edit",
  FileWrite = "file_write",
  FileRead = "file_read",
  Bash = "bash",
  Search = "search",
  Other = "other",
}

/** What a workbench editor tab holds. */
export enum WorkbenchTabKind {
  AgentSession = "agent_session",
  File = "file",
}

/** The messages the sandbox's shell and git hooks post to the daemon's local socket. */
export enum DaemonIpcEventKind {
  TerminalCommand = "terminal_command",
  BranchPushed = "branch_pushed",
}

/** What a telemetry queue does with a batch once its edge has answered. */
export enum TelemetrySendOutcomeKind {
  Accepted = "accepted",
  Retry = "retry",
  Drop = "drop",
  Stop = "stop",
}

/** Every transition the telemetry queue folds through its reducer. */
export enum TelemetryQueueActionKind {
  Enqueued = "enqueued",
  TranscriptEnqueued = "transcript_enqueued",
  Ticked = "ticked",
  SendSettled = "send_settled",
  FlushRequested = "flush_requested",
  PageUnloading = "page_unloading",
}

/** The side effects the telemetry queue reducer asks its shell to perform. */
export enum TelemetryQueueEffectKind {
  Send = "send",
  SendChunks = "send_chunks",
}

/** How a telemetry batch leaves the client, which decides what survives a closing page. */
export enum TelemetrySendMode {
  Normal = "normal",
  Keepalive = "keepalive",
  Beacon = "beacon",
}

/** What the browser's idle machine is told about the candidate's presence. */
export enum IdleMachineInputKind {
  Input = "input",
  BecameVisible = "became_visible",
  Tick = "tick",
}

/** Which way the candidate crossed the idle threshold. */
export enum IdleTransitionKind {
  Started = "started",
  Ended = "ended",
}

// Attention (the surface is on screen and the tab is focused) versus a hard stop
// (the pane closed, or the file selection moved off): the machine folds both.
/** What the diff-panel dwell machine is told about the candidate's attention. */
export enum DwellMachineInputKind {
  AttentionGained = "attention_gained",
  AttentionLost = "attention_lost",
  Stopped = "stopped",
  Tick = "tick",
}

/** Which way a dwell segment closed on a workbench surface. */
export enum DwellTransitionKind {
  Started = "started",
  Ended = "ended",
}

// Mirrors the `reasoning_snapshot_trigger` pgEnum in schema.ts.
/** What caused a reasoning snapshot run: the hourly commit gate, or the freeze. */
export enum ReasoningSnapshotTrigger {
  Scheduled = "scheduled",
  Final = "final",
}

// Mirrors the `reasoning_snapshot_status` pgEnum in schema.ts.
/** Where one reasoning snapshot row is in its lifecycle. */
export enum ReasoningSnapshotStatus {
  Pending = "pending",
  Completed = "completed",
  Failed = "failed",
}

// TS-only: these live inside the snapshot's jsonb graph, never a column.
/** The intent of one contiguous span of activity in a reasoning graph. */
export enum ReasoningStepKind {
  Explore = "explore",
  Plan = "plan",
  Decide = "decide",
  Implement = "implement",
  Verify = "verify",
  Debug = "debug",
  Pivot = "pivot",
  Refactor = "refactor",
  Ship = "ship",
  Stall = "stall",
}

// TS-only: lives inside the snapshot's jsonb graph.
/** How one reasoning node relates to another. */
export enum ReasoningEdgeKind {
  Next = "next",
  Branch = "branch",
  Pivot = "pivot",
  ReturnsTo = "returns_to",
  Verifies = "verifies",
  Fixes = "fixes",
  Revises = "revises",
}

// TS-only: lives inside a node's evidence refs.
/** Which recorded source a reasoning node cites. */
export enum ReasoningEvidenceKind {
  SessionEvent = "session_event",
  AgentMessage = "agent_message",
  Commit = "commit",
}

// TS-only: chosen by the caller of the slice builder, never stored.
/** How much of each recorded item a reasoning slice renders. */
export enum ReasoningSliceDetail {
  /** Tool runs collapse to their names and text is clipped short, for the reasoning graph. */
  Compact = "compact",
  /** Tool runs show their target and any failure, and text is clipped long, for evals. */
  Full = "full",
}

// TS-only: lives inside a node.
/** How sure the judge is that a reasoning node reflects the recorded activity. */
export enum ReasoningConfidence {
  Low = "low",
  Medium = "medium",
  High = "high",
}

// TS-only: a display grouping of `ReasoningStepKind`, never stored.
/** The coarse phase a reasoning step falls in, for the approach strip. */
export enum ReasoningStepFamily {
  Understand = "understand",
  Build = "build",
  Check = "check",
  Stalled = "stalled",
}

// TS-only: a display grouping of workbench metrics, never stored.
/** One way of working with the agent the detail page reads the metrics as. */
export enum WorkingHabitKind {
  Steering = "steering",
  Checking = "checking",
  HandsOn = "hands_on",
  Delegating = "delegating",
}

// TS-only: one row of a working-habit card, never stored.
/** One counted behavior inside a working habit. */
export enum WorkingHabitStatKind {
  Prompts = "prompts",
  PlanModePrompts = "plan_mode_prompts",
  MedianPromptGap = "median_prompt_gap",
  Interrupts = "interrupts",
  DiffReviewRate = "diff_review_rate",
  DiffReviewTime = "diff_review_time",
  TerminalCommands = "terminal_commands",
  HandEditedLines = "hand_edited_lines",
  ManualSaves = "manual_saves",
  Worktrees = "worktrees",
  AgentTurns = "agent_turns",
  ToolCalls = "tool_calls",
  Subagents = "subagents",
  FailedTurns = "failed_turns",
}
