// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// TS-only: decision points are rebuilt from telemetry on every read and stored
// only inside observation jsonb, never in a column of their own.
/** What asked the candidate for a decision: an edit prompt, another tool's prompt, or a finished turn. */
export enum DecisionPointSource {
  Edit = "edit",
  Permission = "permission",
  PostTurnReview = "post_turn_review",
}

/** How telemetry says a permission prompt was answered. */
export enum DecisionPointOutcome {
  Ran = "ran",
  Applied = "applied",
  Modified = "modified",
  Rejected = "rejected",
  Failed = "failed",
  Denied = "denied",
  Unresolved = "unresolved",
}

// TS-only, like the decision enums above: these live in observation jsonb.
/** The kind of application in the foreground during an observed step. */
export enum ObservedApp {
  Editor = "editor",
  Terminal = "terminal",
  Browser = "browser",
  AgentUi = "agent_ui",
  Docs = "docs",
  Other = "other",
}

/** What the candidate was visibly doing during an observed step. */
export enum ObservedActivity {
  ReadingBrief = "reading_brief",
  ExploringCode = "exploring_code",
  ResearchingWeb = "researching_web",
  ReadingDocs = "reading_docs",
  PromptingAgent = "prompting_agent",
  ReviewingAgentOutput = "reviewing_agent_output",
  EditingCode = "editing_code",
  RunningApp = "running_app",
  RunningTests = "running_tests",
  Debugging = "debugging",
  Git = "git",
  Idle = "idle",
  OffTask = "off_task",
  Other = "other",
}

/** How closely the footage shows the candidate looked at what the agent proposed. */
export enum ReviewDepth {
  None = "none",
  Glance = "glance",
  Read = "read",
  Verified = "verified",
}

/** How a decision ended, as the footage and telemetry together tell it. */
export enum ObservedDecisionOutcome {
  Approved = "approved",
  Rejected = "rejected",
  Steered = "steered",
  Interrupted = "interrupted",
  Unclear = "unclear",
}

/** Whether the model could make out the screen in a window. */
export enum ObservationVisibility {
  Clear = "clear",
  PartlyUnreadable = "partly_unreadable",
  Unreadable = "unreadable",
}

/** How observing one window went. */
export enum RecordingObservationWindowOutcome {
  Observed = "observed",
  /** The model answered, but said the screen could not be made out. */
  Unreadable = "unreadable",
  /** No schema-valid answer after the re-ask; the window counts as undigested. */
  Failed = "failed",
  /** The listed window key no longer resolves under the watermark. */
  WindowNotFound = "window_not_found",
}

/** Where a recording's phase timeline came from. */
export enum RecordingTimelineSource {
  Model = "model",
  /** Grouped from steps in code, because the model's timeline never verified. */
  Fallback = "fallback",
}

/** The frame resolutions calibration can ask Gemini for. */
export enum RecordingObservationResolution {
  Low = "low",
  Medium = "medium",
  High = "high",
}

// Mirrors the `recording_observation_scope` pgEnum in schema.ts.
/** What one stored recording observation row holds. */
export enum RecordingObservationScope {
  /** One window's steps, decisions and notes. */
  Window = "window",
  /** The whole recording's phase timeline, rolled up from the window rows. */
  Timeline = "timeline",
}
