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
}

// TS-only: the events page's keyset direction, never stored.
/** Which way an events page steps from the event its cursor names. */
export enum CaptureEventPageDirection {
  Older = "older",
  Newer = "newer",
}
