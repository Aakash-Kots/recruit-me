// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** What a harness HMAC token authorizes: pushing telemetry, exchanging for a push token at setup, or hook delivery from a committed settings file. */
export enum HarnessTokenPurpose {
  Push = "push",
  Setup = "setup",
  Repo = "repo",
}

/** The Claude Code hook events the harness endpoint maps into telemetry. */
export enum ClaudeHookEventName {
  SessionStart = "SessionStart",
  UserPromptSubmit = "UserPromptSubmit",
  PreToolUse = "PreToolUse",
  PostToolUse = "PostToolUse",
  PostToolUseFailure = "PostToolUseFailure",
  Stop = "Stop",
  StopFailure = "StopFailure",
  SessionEnd = "SessionEnd",
  UserPromptExpansion = "UserPromptExpansion",
  PermissionRequest = "PermissionRequest",
  PermissionDenied = "PermissionDenied",
  PostToolBatch = "PostToolBatch",
  Notification = "Notification",
  SubagentStart = "SubagentStart",
  SubagentStop = "SubagentStop",
  PreCompact = "PreCompact",
  PostCompact = "PostCompact",
  InstructionsLoaded = "InstructionsLoaded",
  ConfigChange = "ConfigChange",
  PostModelSwitch = "PostModelSwitch",
  CwdChanged = "CwdChanged",
  TaskCreated = "TaskCreated",
  TaskCompleted = "TaskCompleted",
}

// Mirrors the `claude_session_start_source` pgEnum in schema.ts.
/** How a Claude Code session came to exist, from the `SessionStart.source` field. */
export enum ClaudeSessionStartSource {
  Startup = "startup",
  Resume = "resume",
  Clear = "clear",
  Compact = "compact",
  Fork = "fork",
}

// Mirrors the `claude_stop_failure_kind` pgEnum in schema.ts.
/** The `StopFailure.error` values the mapper classifies; anything else is `Other`. */
export enum ClaudeStopFailureKind {
  RateLimit = "rate_limit",
  AuthenticationFailed = "authentication_failed",
  OauthOrgNotAllowed = "oauth_org_not_allowed",
  AccountOnHold = "account_on_hold",
  BillingError = "billing_error",
  CloudCredentialError = "cloud_credential_error",
  /** An error Claude Code reported that none of the above names. */
  Other = "other",
}

// Mirrors the `claude_permission_mode` pgEnum in schema.ts.
/** The `permission_mode` values Claude Code sends with a hook. */
export enum ClaudePermissionMode {
  Default = "default",
  Plan = "plan",
  AcceptEdits = "acceptEdits",
  BypassPermissions = "bypassPermissions",
  DontAsk = "dontAsk",
  Auto = "auto",
}

/** The `Agent` tool result `status` values; a background agent returns before its totals exist. */
export enum ClaudeAgentToolStatus {
  Completed = "completed",
  AsyncLaunched = "async_launched",
}

/** The `ConfigChange.source` values that name a settings file inside the repository. */
export enum ClaudeConfigChangeSource {
  ProjectSettings = "project_settings",
  LocalSettings = "local_settings",
}

/** The `Notification.notification_type` values the committed matcher registers, all meaning the agent waited on the human. */
export enum ClaudeNotificationType {
  PermissionPrompt = "permission_prompt",
  IdlePrompt = "idle_prompt",
  ElicitationDialog = "elicitation_dialog",
  AgentNeedsInput = "agent_needs_input",
}

/** The Claude Code tools that change a file, whose calls the edit ledger records. */
export enum ClaudeEditToolName {
  Edit = "Edit",
  Write = "Write",
  NotebookEdit = "NotebookEdit",
}

/** The `Write` tool result `type` values: whether the file was new or overwritten. */
export enum ClaudeWriteResultType {
  Create = "create",
  Update = "update",
}

/** Which transport the setup script writes hooks for: a synchronous http POST, or a `curl` command hook. */
export enum HarnessHookTransport {
  Http = "http",
  Command = "command",
}

/** A decision an http hook reply hands back to Claude Code. */
export enum ClaudeHookDecision {
  Block = "block",
}

/** The URL path segment a harness's hook and setup routes live under; Copilot shares Claude Code's. */
export enum HarnessRouteSegment {
  ClaudeCode = "claude-code",
}

/** A non-Claude host that replays Claude's settings file, named in the X-Harness-Host header. */
export enum HarnessHookHost {
  Cursor = "cursor",
}

// Mirrors the `code_edit_origin` pgEnum in schema.ts. Human means outside a
// captured agent turn, so another tool's edits between prompts land there too.
/** What made a recorded file edit: the agent's edit tool, the agent's shell, or neither. */
export enum CodeEditOrigin {
  AgentTool = "agent_tool",
  AgentShell = "agent_shell",
  Human = "human",
}

// Mirrors the `code_edit_status` pgEnum in schema.ts. Proposed is the only
// non-terminal state; a turn ending with an edit still proposed marks it rejected.
/** Where one agent file edit stands between the agent proposing it and the file changing. */
export enum CodeEditStatus {
  Proposed = "proposed",
  Applied = "applied",
  Modified = "modified",
  Rejected = "rejected",
  Failed = "failed",
}

/** The hook edge a working-tree snapshot was taken at; none is a chain's first snapshot. */
export enum SnapshotBoundary {
  Prompt = "prompt",
  Stop = "stop",
  /** Just before an agent shell command runs. */
  ToolPre = "tool_pre",
  /** Just after an agent shell command finishes or fails. */
  ToolPost = "tool_post",
  None = "none",
}

// TS-only: the decision ensure-harness-worktree acts on, never stored.
/** How a snapshot's git worktree key binds to an assessment worktree row. */
export enum WorktreeBindingKind {
  /** A row already carries this key. */
  Keyed = "keyed",
  /** The unkeyed default row, created or found, takes this key. */
  AdoptDefault = "adopt_default",
  /** The default row belongs to another worktree, so this one gets its own. */
  InsertKeyed = "insert_keyed",
}

// The Claude Code transcript JSONL is internal and unstable; these are the line
// shapes the parser recognises, and every other `type` is skipped.
/** The transcript line types the parser reads. */
export enum ClaudeTranscriptLineType {
  User = "user",
  Assistant = "assistant",
  System = "system",
  Attachment = "attachment",
}

/** The message content block types the transcript parser reads; others are skipped. */
export enum ClaudeTranscriptBlockType {
  Text = "text",
  Image = "image",
  Thinking = "thinking",
  ToolUse = "tool_use",
  ToolResult = "tool_result",
}

/** The `system` line subtypes the transcript parser reads; others are skipped. */
export enum ClaudeTranscriptSystemSubtype {
  CompactBoundary = "compact_boundary",
  ApiError = "api_error",
}

// Every other attachment type is injected context (CLAUDE.md, file contents,
// reminders), so the parser never surfaces it.
/** The `attachment` line types the transcript parser reads. */
export enum ClaudeTranscriptAttachmentType {
  QueuedCommand = "queued_command",
}

/** Whether a queued command is a prompt the human typed mid-turn or a background-task notification. */
export enum ClaudeQueuedCommandMode {
  Prompt = "prompt",
  TaskNotification = "task-notification",
}

/** What started a compaction, from a `compact_boundary` line's metadata. */
export enum ClaudeCompactTrigger {
  Auto = "auto",
  Manual = "manual",
}

// A user line with no `origin` is typed by the human; any other kind (task
// notification, coordinator, peer) was injected by Claude Code.
/** The `origin.kind` of a user line the human typed. */
export enum ClaudeTranscriptOriginKind {
  Human = "human",
}
