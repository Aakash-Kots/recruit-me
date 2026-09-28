// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** What one rendered line in the search terminal is. */
export enum TerminalLineKind {
  Prompt = "prompt",
  Intent = "intent",
  Warn = "warn",
  Note = "note",
  Result = "result",
  Empty = "empty",
  Error = "error",
}

/** The pipeline stages a search runs through, in execution order. */
export enum SearchStage {
  Understand = "understand",
  Recall = "recall",
  Rerank = "rerank",
  Score = "score",
}

// Termination and transport failure belong to the envelope, not here, so this
// union only ever names things the search itself produces. There is no status
// member beside a stage: a stage that settled is simply followed by the next
// one, and degradation and failure have their own events.
/** Domain events the search stream emits, used as SSE event names on both ends. */
export enum SearchStreamEvent {
  Status = "status",
  Intent = "intent",
  Warn = "warn",
  Result = "result",
  Empty = "empty",
  Failed = "failed",
}

// A verb only wins if its whole argument shape matches, so "open source rust
// developer" stays a search rather than becoming a broken `open` command.
/** What one line of prompt input turned out to be. */
export enum TerminalInputKind {
  Query = "query",
  Command = "command",
}

/** Verbs the prompt recognises; anything else is treated as a new query. */
export enum SearchTerminalCommand {
  Open = "open",
  Close = "close",
  Drop = "drop",
  Clear = "clear",
  Help = "help",
}

// Only the parsed fields that render as removable filter tokens. Soft signals
// and claims to verify are shown as prose because dropping them would not
// change which people come back.
/** Which part of a parsed intent one filter token came from. */
export enum SearchIntentFacet {
  Language = "language",
  Location = "location",
  MinYears = "min_years",
}

/** Everything that can change the terminal's state. */
export enum TerminalDispatchKind {
  BeginRun = "begin_run",
  Stream = "stream",
  Draft = "draft",
  Command = "command",
  // Separate from the Open and Close commands, which address a result by its
  // ordinal in the newest run. A click already knows the exact line, and older
  // runs stay on screen where that ordinal means something else.
  ToggleEvidence = "toggle_evidence",
  // The card is the only place that knows the role candidate an assessment just went to,
  // and re-running the search to see it would be a paid call to render a badge.
  AddRoleCandidate = "add_role_candidate",
}

// A command's error and a dropped connection are both stage-less error lines,
// and `help` output is a note like the run summary; only this tells them apart.
/** Whether a note or error belongs to a search run or answers a typed command. */
export enum TerminalLineScope {
  Run = "run",
  Command = "command",
}

/** Lifecycle of the terminal itself. */
export enum SearchTerminalStatus {
  Idle = "idle",
  Streaming = "streaming",
  Settled = "settled",
  Failed = "failed",
}
