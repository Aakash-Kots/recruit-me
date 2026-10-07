// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Every id-taking tool re-checks its id against the workspace on each call, and
// `search_workspace` is how the model turns a name into one. Proposal tools write
// nothing but a pending action the recruiter must confirm.
/** The tools the copilot model may call. */
export enum CopilotToolName {
  SearchWorkspace = "search_workspace",
  GetAssessmentOverview = "get_assessment_overview",
  ListCommits = "list_commits",
  GetPullRequests = "get_pull_requests",
  /** Retired workbench prompt list; kept so stored threads still label it. */
  ListPrompts = "list_prompts",
  ListAgentSessions = "list_agent_sessions",
  /** Retired workbench transcript read; kept so stored threads still label it. */
  GetTranscriptWindow = "get_transcript_window",
  /** Retired workbench terminal log; kept so stored threads still label it. */
  ListTerminalCommands = "list_terminal_commands",
  /** Retired reasoning-graph read; kept so stored threads still label it. */
  GetReasoningGraph = "get_reasoning_graph",
  ResolveEvidence = "resolve_evidence",
  SearchActivity = "search_activity",
  ListTurns = "list_turns",
  GetWindow = "get_window",
  ListChanges = "list_changes",
  ListRoles = "list_roles",
  GetRole = "get_role",
  GetRoleCandidate = "get_role_candidate",
  ListRoleAssessments = "list_role_assessments",
  GetRoleAssessment = "get_role_assessment",
  ListCandidates = "list_candidates",
  GetCandidate = "get_candidate",
  GetCandidateResume = "get_candidate_resume",
  ListAssessments = "list_assessments",
  Compare = "compare",
  SetRoleCandidateStatus = "set_role_candidate_status",
  AddRoleCandidateNote = "add_role_candidate_note",
  CreateRole = "create_role",
  ShortlistCandidate = "shortlist_candidate",
  IssueAssessment = "issue_assessment",
  UpdateRole = "update_role",
  CancelAssessment = "cancel_assessment",
  CompleteAssessment = "complete_assessment",
  AddRoleAssessment = "add_role_assessment",
  RemoveRoleAssessment = "remove_role_assessment",
  UpdateRoleAssessment = "update_role_assessment",
  SetRoleAssessmentStatus = "set_role_assessment_status",
  SearchCompanyContext = "search_company_context",
}

// TS-only: a new tool must say whether it only reads or proposes a change, since a
// proposal's card renders as an action, not a step.
/** Whether a copilot tool reads the workspace or proposes a change to it. */
export enum CopilotToolEffect {
  Read = "read",
  Propose = "propose",
}

// DB-backed: mirror of the `copilot_action_kind` pgEnum in schema.ts.
/** The change a copilot action proposes, one per proposal tool. */
export enum CopilotActionKind {
  SetRoleCandidateStatus = "set_role_candidate_status",
  AddRoleCandidateNote = "add_role_candidate_note",
  CreateRole = "create_role",
  ShortlistCandidate = "shortlist_candidate",
  IssueAssessment = "issue_assessment",
  UpdateRole = "update_role",
  CancelAssessment = "cancel_assessment",
  CompleteAssessment = "complete_assessment",
  AddRoleAssessment = "add_role_assessment",
  RemoveRoleAssessment = "remove_role_assessment",
  UpdateRoleAssessment = "update_role_assessment",
  SetRoleAssessmentStatus = "set_role_assessment_status",
}

// DB-backed: mirror of the `copilot_action_status` pgEnum in schema.ts. Expiry is
// derived from `expires_at` on read, never stored, so no sweeper is needed.
/** Where a stored copilot action stands. */
export enum CopilotActionStatus {
  Pending = "pending",
  Confirmed = "confirmed",
  Dismissed = "dismissed",
  Failed = "failed",
}

// TS-only: the stored status plus Expired, which is a pending row past its deadline.
/** What an action card shows. */
export enum CopilotActionDisplayStatus {
  Pending = "pending",
  Confirmed = "confirmed",
  Dismissed = "dismissed",
  Failed = "failed",
  Expired = "expired",
}

/** The recruiter's answer to a pending copilot action. */
export enum CopilotActionDecision {
  Confirm = "confirm",
  Dismiss = "dismiss",
}

// TS-only: derived from a tool row's error, never stored. Self-corrections are the
// model fixing its own arguments, so the activity log hides them.
/** Why a copilot tool call failed, as the activity log shows it. */
export enum CopilotStepFailure {
  None = "none",
  SelfCorrected = "self_corrected",
  Domain = "domain",
}

// TS-only: a failed frame carries it, and a reload derives it from the stored row's
// `canceled` flag. Rate-limit refusals leave no row, so they only ever arrive live.
/** Why a copilot turn ended without an answer, as its failure notice tells the recruiter. */
export enum CopilotTurnFailure {
  Errored = "errored",
  Canceled = "canceled",
  UserRateLimited = "user_rate_limited",
  WorkspaceRateLimited = "workspace_rate_limited",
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

// TS-only: no column stores it. It names what a focus ref or a search match points at.
/** A kind of workspace record the copilot can find and pin. */
export enum CopilotEntityKind {
  Assessment = "assessment",
  Candidate = "candidate",
  Role = "role",
  RoleCandidate = "role_candidate",
  RoleAssessment = "role_assessment",
}

/** What a member may do on a copilot thread: the author sends, managers only read. */
export enum CopilotThreadAccess {
  Author = "author",
  Reader = "reader",
}

/** Whether a failed mint or connect is worth retrying. */
export enum CopilotAccessFailure {
  Permanent = "permanent",
  Transient = "transient",
}

// Names the table a `search_activity` hit came from, so its `key` prefix and the
// UI's deep-link both know how to resolve it back.
/** Which kind of record one `search_activity` hit points at. */
export enum CopilotSearchHitKind {
  Prompt = "prompt",
  Commit = "commit",
  TerminalCommand = "terminal_command",
  /** A screen recording observation: an on-screen step, AI use, or a quote. */
  Recording = "recording",
}

/** Frames the client sends up the copilot socket. */
export enum CopilotClientFrameKind {
  UserMessage = "user_message",
  Cancel = "cancel",
  Attach = "attach",
  ActionDecision = "action_decision",
}

/** Frames the server sends down the copilot socket, each stamped with a monotonic seq. */
export enum CopilotServerFrameKind {
  UserAccepted = "user_accepted",
  Delta = "delta",
  ReasoningDelta = "reasoning_delta",
  SegmentStarted = "segment_started",
  ToolCall = "tool_call",
  ToolResult = "tool_result",
  Done = "done",
  Canceled = "canceled",
  Failed = "failed",
  ReplayGap = "replay_gap",
  ActionProposed = "action_proposed",
  ActionUpdated = "action_updated",
  ActionDecisionFailed = "action_decision_failed",
}

/** The actions the copilot store's pure reducer folds into state. */
export enum CopilotDispatchKind {
  ThreadLoaded = "thread_loaded",
  ConnectionChanged = "connection_changed",
  ConnectionClosed = "connection_closed",
  UserMessageSent = "user_message_sent",
  ServerFrames = "server_frames",
  TurnTimedOut = "turn_timed_out",
  ActionDecisionSent = "action_decision_sent",
}

/** The copilot socket's connection lifecycle, as the client store tracks it. */
export enum CopilotConnectionStatus {
  Idle = "idle",
  Connecting = "connecting",
  Open = "open",
  Reconnecting = "reconnecting",
  Closed = "closed",
}

// Application close codes in the 4000–4999 range, mirroring the workbench socket.
/** Why the copilot socket closed, so the client knows whether to retry. */
export enum CopilotCloseCode {
  /** Missing/invalid/expired token — client re-mints and retries. */
  Unauthorized = 4401,
  /** The member left the workspace or lost access — client does NOT retry. */
  Forbidden = 4403,
  /** The thread is gone or not readable by this member — client does NOT retry. */
  NotFound = 4404,
}

/** Which threads the History popover lists: the viewer's own, every member's, or the viewer's deleted ones. */
export enum CopilotHistoryScope {
  Mine = "mine",
  AllMembers = "all_members",
  Deleted = "deleted",
}

/** The local-calendar recency groups the History popover sorts threads into. */
export enum CopilotHistoryBucket {
  Today = "today",
  Yesterday = "yesterday",
  PreviousSevenDays = "previous_seven_days",
  Older = "older",
}

/** A copilot header tab: a saved thread, or a new chat that has no thread yet. */
export enum CopilotTabKind {
  Thread = "thread",
  Draft = "draft",
}

/** What `compare` lays side by side. */
export enum CopilotCompareKind {
  Assessment = "assessment",
  Candidate = "candidate",
}

// TS-only: a closed list of facts, so a model-made judgement (a claim verdict)
// has no field to be asked for by and cannot land in a comparison.
/** One fact `compare` can put in a row. */
export enum CopilotCompareField {
  Status = "status",
  Environment = "environment",
  SubmittedAt = "submitted_at",
  ActiveHours = "active_hours",
  ExpectedHours = "expected_hours",
  CommitCount = "commit_count",
  PullRequestCount = "pull_request_count",
  ReviewCount = "review_count",
  AgentSessionCount = "agent_session_count",
  PromptCount = "prompt_count",
  TerminalCommandCount = "terminal_command_count",
  Roles = "roles",
  AssessmentsIssued = "assessments_issued",
  AssessmentsSubmitted = "assessments_submitted",
  LatestAssessmentStatus = "latest_assessment_status",
  LastActivity = "last_activity",
}

/** The part of the viewer's local day the empty-state greeting names. */
export enum CopilotDaypart {
  Morning = "morning",
  Afternoon = "afternoon",
  Evening = "evening",
}

// TS-only: the order here is the order a grouped card renders its sections in.
/** The setup-page section an action card groups a row under once it has many. */
export enum CopilotActionCardSection {
  Basics = "basics",
  Setup = "setup",
  Brief = "brief",
  Grading = "grading",
}

/** Whether an action card shows its rows as one table or as sections. */
export enum CopilotActionCardLayout {
  Table = "table",
  Grouped = "grouped",
}

/** Whether an action card row compares before with after, or shows one value. */
export enum CopilotActionCardRowKind {
  Change = "change",
  Value = "value",
}

/** How an action card renders one value. */
export enum CopilotActionCardValueKind {
  Text = "text",
  Muted = "muted",
  Status = "status",
  List = "list",
}

/** What a change does to one item of a listed value. */
export enum CopilotActionListItemChange {
  Kept = "kept",
  Added = "added",
  Removed = "removed",
}

/** The prose an action card shows in full under its rows. */
export enum CopilotActionCardBlockKind {
  Note = "note",
  Brief = "brief",
  BriefDiff = "brief_diff",
}

/** What an answer's evidence citation points at, which picks its chip. */
export enum CopilotCitationKind {
  /** `S:`, `E:`, `D:`, `R:` or `O:`, a row of the candidate's captured session. */
  SessionActivity = "session_activity",
  /** `C:<sha>`. */
  Commit = "commit",
  /** `P:<number>`. */
  PullRequest = "pull_request",
  /** `T:<milestone>`, a point in the assessment's timeline. */
  Milestone = "milestone",
  /** `K:<chunkId>`, a passage of a company document. */
  CompanyDocument = "company_document",
}
