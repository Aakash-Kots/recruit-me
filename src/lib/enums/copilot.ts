// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Closure-scoped: every tool is bound to one assessment at construction, so none
// takes an assessment, organization or user id as input. The model cannot address
// another record because no tool has a parameter for one.
/** The read-only tools the copilot model may call. */
export enum CopilotToolName {
  GetAssessmentOverview = "get_assessment_overview",
  ListCommits = "list_commits",
  GetPullRequests = "get_pull_requests",
  GetHumanReview = "get_human_review",
  ListPrompts = "list_prompts",
  ListAgentSessions = "list_agent_sessions",
  GetTranscriptWindow = "get_transcript_window",
  ListTerminalCommands = "list_terminal_commands",
  GetReasoningGraph = "get_reasoning_graph",
  ResolveEvidence = "resolve_evidence",
  SearchActivity = "search_activity",
}

// DB-backed: mirror of the `copilot_message_role` pgEnum in schema.ts.
/** Who authored a persisted copilot message. */
export enum CopilotMessageRole {
  User = "user",
  Assistant = "assistant",
  Tool = "tool",
}

// DB-backed: mirror of the `copilot_message_status` pgEnum in schema.ts. A tool row
// streams until its result lands; whether the tool errored is the payload's `isError`.
/** The lifecycle of a persisted copilot message. */
export enum CopilotMessageStatus {
  Streaming = "streaming",
  Completed = "completed",
  Failed = "failed",
}

// Discriminates the stored `payload` jsonb: user prompts, one assistant row per model
// round, and tool rows carrying the call and its result so a thread replays without re-running.
/** The shape of a persisted copilot message's payload. */
export enum CopilotMessagePayloadKind {
  User = "user",
  Text = "text",
  Tool = "tool",
}
