// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** The capture consent a candidate agreed to when they connected a device; mirrors the `agentic_capture_consent_version` pgEnum. */
export enum AgenticCaptureConsentVersion {
  V1 = "v1",
}

// A backfill arrives included (the candidate ticked it in the CLI); a project
// first seen by live capture arrives pending for review on the page.
/** Whether a captured project's sessions are kept; mirrors the `agentic_capture_project_status` pgEnum. */
export enum AgenticCaptureProjectStatus {
  Pending = "pending",
  Included = "included",
  Excluded = "excluded",
}

/** How a captured session's first range arrived; mirrors the `agentic_capture_session_source` pgEnum. */
export enum AgenticCaptureSessionSource {
  Backfill = "backfill",
  Live = "live",
}

// TS-only: records live in Storage objects, never in a column.
/** What one condensed transcript record describes; the `kind` every format-v1 record carries. */
export enum AgenticCondensedRecordKind {
  SessionMeta = "session_meta",
  UserPrompt = "user_prompt",
  UserInterrupt = "user_interrupt",
  AssistantText = "assistant_text",
  ToolUse = "tool_use",
  ToolResult = "tool_result",
  Thinking = "thinking",
  Usage = "usage",
  Compaction = "compaction",
  ApiError = "api_error",
  SessionTitle = "session_title",
}

/** The JSON type of one input value of an unclassified tool call, kept in place of the value. */
export enum AgenticJsonValueType {
  String = "string",
  Number = "number",
  Boolean = "boolean",
  Null = "null",
  Array = "array",
  Object = "object",
}
