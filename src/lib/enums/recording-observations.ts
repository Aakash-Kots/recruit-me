// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// TS-only: these live in observation jsonb, never in a column of their own.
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
}

/** How closely the candidate looked at the agent's work. */
export enum ReviewDepth {
  /** Never looked at it. */
  None = "none",
  /** Scrolled past or opened it for a moment. */
  Glance = "glance",
  /** Read through it. */
  Read = "read",
  /** Read it and checked it by running or testing. */
  Verified = "verified",
  /** The footage doesn't settle it. */
  Unclear = "unclear",
}

/** The frame resolutions calibration can ask Gemini for. */
export enum RecordingObservationResolution {
  Low = "low",
  Medium = "medium",
  High = "high",
}
