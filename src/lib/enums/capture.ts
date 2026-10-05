// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `capture_scope_kind` pgEnum in schema.ts.
/** What a capture scope belongs to: an assessment attempt or its recorded follow-up. */
export enum CaptureScopeKind {
  Assessment = "assessment",
  FollowUp = "follow_up",
}

// Mirrors the `capture_source` pgEnum in schema.ts.
/** Which emitter wrote a capture stream's events. */
export enum CaptureSource {
  AgentHooks = "agent_hooks",
  WorkingTreeSnapshot = "working_tree_snapshot",
  /** The Claude Code transcript, uploaded in byte ranges by the committed script. */
  AgentTranscript = "agent_transcript",
  /** The Telos editor extension: saves, terminal commands, idle spells and diff views. */
  EditorExtension = "editor_extension",
}

// Mirrors the `capture_capability` pgEnum in schema.ts.
/** What a capture stream could observe, so "didn't happen" reads apart from "couldn't see". */
export enum CaptureCapability {
  Prompts = "prompts",
  FinalReply = "final_reply",
  ToolCalls = "tool_calls",
  Permissions = "permissions",
  Subagents = "subagents",
  Edits = "edits",
  WorkingTree = "working_tree",
  TokenUsage = "token_usage",
  /** The agent's replies between tool calls, not only its final one. */
  IntermediateText = "intermediate_text",
  Saves = "saves",
  Terminal = "terminal",
  Idle = "idle",
  DiffReview = "diff_review",
  /** A snapshot before and after every agent shell command. */
  ShellDiffs = "shell_diffs",
}

// Mirrors the `capture_event_kind` pgEnum in schema.ts.
/** What the source called a raw capture event, prefixed by source so two sources never collide. */
export enum CaptureEventKind {
  HookSessionStart = "hook_session_start",
  HookUserPromptSubmit = "hook_user_prompt_submit",
  HookUserPromptExpansion = "hook_user_prompt_expansion",
  HookPreToolUse = "hook_pre_tool_use",
  HookPostToolUse = "hook_post_tool_use",
  HookPostToolUseFailure = "hook_post_tool_use_failure",
  HookPostToolBatch = "hook_post_tool_batch",
  HookPermissionRequest = "hook_permission_request",
  HookPermissionDenied = "hook_permission_denied",
  HookStop = "hook_stop",
  HookStopFailure = "hook_stop_failure",
  HookSubagentStart = "hook_subagent_start",
  HookSubagentStop = "hook_subagent_stop",
  HookPreCompact = "hook_pre_compact",
  HookPostCompact = "hook_post_compact",
  HookNotification = "hook_notification",
  HookInstructionsLoaded = "hook_instructions_loaded",
  HookConfigChange = "hook_config_change",
  HookPostModelSwitch = "hook_post_model_switch",
  HookCwdChanged = "hook_cwd_changed",
  HookTaskCreated = "hook_task_created",
  HookTaskCompleted = "hook_task_completed",
  HookSessionEnd = "hook_session_end",
  SnapshotWindow = "snapshot_window",
  TranscriptUserPrompt = "transcript_user_prompt",
  TranscriptToolResults = "transcript_tool_results",
  TranscriptAssistant = "transcript_assistant",
  TranscriptApiError = "transcript_api_error",
  TranscriptCompaction = "transcript_compaction",
  TranscriptQueuedCommand = "transcript_queued_command",
  EditorFileSaved = "editor_file_saved",
  EditorTerminalCommand = "editor_terminal_command",
  EditorIdleStarted = "editor_idle_started",
  EditorIdleEnded = "editor_idle_ended",
  EditorDiffFileViewed = "editor_diff_file_viewed",
  EditorDiffPanelDwell = "editor_diff_panel_dwell",
}

// TS-only: a key of `capture_event.body_refs`, never a column.
/** Which large text a capture body holds for its event, which also says how to parse it. */
export enum CaptureBodyField {
  Prompt = "prompt",
  AssistantMessage = "assistant_message",
  CompactSummary = "compact_summary",
  /** A tool's output, or its error when the call failed. */
  ToolOutput = "tool_output",
  Plan = "plan",
  /** JSON of an edit tool's input. */
  EditInput = "edit_input",
  /** JSON of the edit tool response fields the projector reads. */
  EditResponse = "edit_response",
  /** The whole file as the edit tool read it, before the edit. */
  EditOriginalFile = "edit_original_file",
}

// Mirrors the `capture_file_content_kind` pgEnum in schema.ts.
/** Whether a captured file version is stored as text or kept as a sha and size only. */
export enum CaptureFileContentKind {
  Text = "text",
  Binary = "binary",
}

// Mirrors the `agent_turn_outcome` pgEnum in schema.ts.
/** How one agent turn ended, or that it hasn't. */
export enum AgentTurnOutcome {
  Completed = "completed",
  /** Closed by the next prompt with no Stop, or cut short by an interrupt. */
  Interrupted = "interrupted",
  Failed = "failed",
  /** The route refused the prompt, so the agent never saw it. */
  Blocked = "blocked",
  Open = "open",
}

// Mirrors the `agent_span_kind` pgEnum in schema.ts.
/** What one span inside an agent turn is. */
export enum AgentSpanKind {
  ToolCall = "tool_call",
  Permission = "permission",
  Subagent = "subagent",
  Compaction = "compaction",
  Task = "task",
  ConfigChange = "config_change",
  InstructionsLoaded = "instructions_loaded",
  Notification = "notification",
  ModelSwitch = "model_switch",
  /** A reply the agent wrote between tool calls, from the transcript. */
  AssistantMessage = "assistant_message",
  ApiError = "api_error",
}

// Mirrors the `agent_span_outcome` pgEnum in schema.ts.
/** How a span ended: a tool call's result, or a permission prompt's answer. */
export enum AgentSpanOutcome {
  Succeeded = "succeeded",
  Failed = "failed",
  Interrupted = "interrupted",
  Allowed = "allowed",
  Denied = "denied",
  Open = "open",
}

// Mirrors the `verification_category` pgEnum in schema.ts.
/** Which kind of check a command runs. */
export enum VerificationCategory {
  Test = "test",
  Build = "build",
  Lint = "lint",
  Typecheck = "typecheck",
}

// Mirrors the `code_change_origin` pgEnum in schema.ts.
/** Who made a code change, or that no single writer can be named. */
export enum CodeChangeOrigin {
  AgentTool = "agent_tool",
  AgentShell = "agent_shell",
  Human = "human",
  Unattributed = "unattributed",
  /** Nothing tracked wrote it, but nothing showed the candidate idle either. */
  Untracked = "untracked",
}

// Mirrors the `code_change_status` pgEnum in schema.ts.
/** Where one code change stands between the agent proposing it and the file changing. */
export enum CodeChangeStatus {
  Proposed = "proposed",
  Applied = "applied",
  Modified = "modified",
  Rejected = "rejected",
  Failed = "failed",
}

// Mirrors the `code_change_attribution_basis` pgEnum in schema.ts.
/** How a code change's origin was decided, so an assumption is never silent. */
export enum CodeChangeAttributionBasis {
  /** The agent's own edit hook reported it. */
  EditHook = "edit_hook",
  /** The window was one command's own bracket. */
  CommandWindow = "command_window",
  /** The window was a whole turn, with the turn's shell calls as candidates. */
  TurnWindow = "turn_window",
  /** No agent writer overlapped the window. */
  NoAgentWriter = "no_agent_writer",
  /** One of several candidate commands named the path. */
  Inferred = "inferred",
  /** No agent turn was running at any point in the window. */
  IdleWindow = "idle_window",
  /** No agent writer overlapped the window, and the candidate saved the path in it. */
  EditorSave = "editor_save",
}

// Mirrors the `human_action_kind` pgEnum in schema.ts.
/** What one thing the candidate did in their editor is. */
export enum HumanActionKind {
  FileSaved = "file_saved",
  TerminalCommand = "terminal_command",
  DiffViewed = "diff_viewed",
  Idle = "idle",
}

// Mirrors the `capture_annotation_kind` pgEnum in schema.ts.
/** What a capture annotation holds. */
export enum CaptureAnnotationKind {
  Metric = "metric",
  /** What one prompt asked the agent to do. */
  PromptIntent = "prompt_intent",
  /** What the screen recording showed over a stretch of the session. */
  RecordingObservation = "recording_observation",
}

// Mirrors the `capture_annotation_producer` pgEnum in schema.ts.
/** What wrote a capture annotation. */
export enum CaptureAnnotationProducer {
  Rule = "rule",
  Model = "model",
}

// Mirrors the `capture_annotation_run_status` pgEnum in schema.ts.
/** Where one model labelling run over a session record stands. */
export enum CaptureAnnotationRunStatus {
  Running = "running",
  Completed = "completed",
  Failed = "failed",
}

// TS-only: what a labelling function returns, never stored.
/** Whether a labelling request ran, or found nothing it could label. */
export enum CaptureAnnotationLabelOutcomeKind {
  Run = "run",
  Unavailable = "unavailable",
}

// TS-only: stored inside `capture_annotation.value`.
/** What a prompt asked the agent to do. */
export enum PromptIntent {
  Explore = "explore",
  Plan = "plan",
  Implement = "implement",
  Fix = "fix",
  Verify = "verify",
  Refactor = "refactor",
  Redirect = "redirect",
  Other = "other",
  Unclear = "unclear",
}

// TS-only: stored inside `capture_annotation.value`.
/** Which part of a watched recording window one `recording_observation` row is. */
export enum RecordingObservationItem {
  /** The window itself: watched, unreadable, or failed. */
  Window = "window",
  Step = "step",
  /** AI use on screen that telemetry didn't capture. */
  UnhookedAgent = "unhooked_agent",
  SaidAloud = "said_aloud",
}

// TS-only: stored inside `capture_annotation.value`.
/** How much of the task a prompt covered. */
export enum PromptScope {
  WholeTask = "whole_task",
  OnePart = "one_part",
  SmallTweak = "small_tweak",
  Unclear = "unclear",
}

// Mirrors the `capture_metric_name` pgEnum in schema.ts.
/** One rule metric computed over a scope's L1 rows, live or frozen in a session record. */
export enum CaptureMetricName {
  PromptCount = "prompt_count",
  MedianPromptGapMs = "median_prompt_gap_ms",
  MedianPromptChars = "median_prompt_chars",
  InterruptCount = "interrupt_count",
  FailedTurnCount = "failed_turn_count",
  PlanModePromptCount = "plan_mode_prompt_count",
  ToolUseCount = "tool_use_count",
  PermissionPromptCount = "permission_prompt_count",
  CompactionCount = "compaction_count",
  SubagentToolCallCount = "subagent_tool_call_count",
  SessionCount = "session_count",
  SubagentCount = "subagent_count",
  SubagentTypeCounts = "subagent_type_counts",
  RejectedEditCount = "rejected_edit_count",
  ModifiedEditCount = "modified_edit_count",
  ManualLinesChanged = "manual_lines_changed",
  AttributedLineCoverage = "attributed_line_coverage",
  ManualSaveCount = "manual_save_count",
  TerminalCommandCount = "terminal_command_count",
  ActiveMs = "active_ms",
  IdleMs = "idle_ms",
  DiffReviewMs = "diff_review_ms",
  DiffReviewCount = "diff_review_count",
  ReviewAfterTurnRate = "review_after_turn_rate",
  AgentLinesKept = "agent_lines_kept",
  AgentLinesRewritten = "agent_lines_rewritten",
  AgentLinesReverted = "agent_lines_reverted",
  AgentLinesUnknown = "agent_lines_unknown",
  RecordingCoverageRatio = "recording_coverage_ratio",
  UnrecordedPromptCount = "unrecorded_prompt_count",
  UnrecordedEditCount = "unrecorded_edit_count",
}

// TS-only: the events page's keyset direction, never stored.
/** Which way an events page steps from the event its cursor names. */
export enum CaptureEventPageDirection {
  Older = "older",
  Newer = "newer",
}

/** How an L1 value compares with the one today's ingest wrote for the same thing. */
export enum CaptureProjectionComparisonVerdict {
  Match = "match",
  Expected = "expected",
  Unexpected = "UNEXPECTED",
}
