// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Closure-scoped: every tool is bound to one assessment at construction, so none
// takes an assessment, organization or user id as input. The model cannot address
// another record because no tool has a parameter for one.
/** The read-only tools the recruiter chat model may call over one assessment. */
export enum RecruiterChatToolName {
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

// Names the table a `search_activity` hit came from, so its `key` prefix and the
// UI's deep-link both know how to resolve it back.
/** Which kind of record one `search_activity` hit points at. */
export enum RecruiterChatSearchHitKind {
  Prompt = "prompt",
  Commit = "commit",
  TerminalCommand = "terminal_command",
  ReasoningNode = "reasoning_node",
}

// DB-backed: mirror of the `assessment_chat_message_role` pgEnum in schema.ts.
/** Who authored a persisted chat message. */
export enum AssessmentChatMessageRole {
  User = "user",
  Assistant = "assistant",
  Tool = "tool",
}

// Discriminates the stored `payload` jsonb: text rows carry prose, tool rows
// carry the call and its truncated result so a thread replays without re-running.
/** The shape of a persisted chat message's payload. */
export enum AssessmentChatMessagePayloadKind {
  Text = "text",
  Tool = "tool",
}

// DB-backed: mirror of the `assessment_chat_message_status` pgEnum in schema.ts.
/** The lifecycle of a persisted chat message. */
export enum AssessmentChatMessageStatus {
  Streaming = "streaming",
  Completed = "completed",
  Failed = "failed",
}

/** Frames the client sends up the chat socket. */
export enum RecruiterChatClientFrameKind {
  UserMessage = "user_message",
  Cancel = "cancel",
  Attach = "attach",
}

/** Frames the server sends down the chat socket, each stamped with a monotonic seq. */
export enum RecruiterChatServerFrameKind {
  Delta = "delta",
  ReasoningDelta = "reasoning_delta",
  SegmentStarted = "segment_started",
  ToolCall = "tool_call",
  ToolResult = "tool_result",
  Done = "done",
  Canceled = "canceled",
  Failed = "failed",
  ReplayGap = "replay_gap",
}

/** The actions the chat store's pure reducer folds into state. */
export enum AssessmentChatDispatchKind {
  ThreadReset = "thread_reset",
  ThreadLoaded = "thread_loaded",
  ConnectionChanged = "connection_changed",
  UserMessageSent = "user_message_sent",
  ServerFrame = "server_frame",
  TurnTimedOut = "turn_timed_out",
}

/** The chat socket's connection lifecycle, as the client store tracks it. */
export enum AssessmentChatConnectionStatus {
  Idle = "idle",
  Connecting = "connecting",
  Open = "open",
  Reconnecting = "reconnecting",
  Closed = "closed",
}

// Application close codes in the 4000–4999 range, mirroring the workbench socket.
/** Why the chat socket closed, so the client knows whether to retry. */
export enum RecruiterChatCloseCode {
  /** Missing/invalid/expired token — client re-mints and retries. */
  Unauthorized = 4401,
  /** Token is for another thread/assessment — client does NOT retry. */
  Forbidden = 4403,
  /** The thread is gone — client does NOT retry. */
  NotFound = 4404,
}
