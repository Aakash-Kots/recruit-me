import type { ScoreBreakdownTerm } from "@/lib/enums/search";
import type {
  SearchIntentFacet,
  SearchStage,
  SearchTerminalCommand,
  SearchTerminalStatus,
  TerminalDispatchKind,
  TerminalInputKind,
  TerminalLineKind,
  TerminalLineScope,
} from "@/lib/enums/search-terminal";
import type {
  SearchIntent,
  SearchIntentDrop,
  SearchStreamMessage,
  SearchTerminalResult,
} from "@/lib/schemas";
import type { EventStreamClientEvent } from "@/lib/types/event-stream";
import type { CandidateRoleSummary } from "@/lib/types/role-candidates";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminalLineBase = {
  id: string;
};

/** The query as the recruiter typed it, echoed above its own output. */
export type TerminalPromptLine = TerminalLineBase & {
  kind: TerminalLineKind.Prompt;
  rawQuery: string;
};

/** The parsed intent, rendered as the flags of the command that ran. */
export type TerminalIntentLine = TerminalLineBase & {
  kind: TerminalLineKind.Intent;
  intent: SearchIntent;
  /** Carried so a token can link to the same search minus one filter. */
  rawQuery: string;
  isCached: boolean;
};

/** A degradation that changed the result and would otherwise be invisible. */
export type TerminalWarnLine = TerminalLineBase & {
  kind: TerminalLineKind.Warn;
  text: string;
};

/** A remark about the run that is not a failure and not a degradation. */
export type TerminalNoteLine = TerminalLineBase & {
  kind: TerminalLineKind.Note;
  text: string;
  scope: TerminalLineScope;
};

/** A search that stopped, and the stage it stopped at. */
export type TerminalErrorLine = TerminalLineBase & {
  kind: TerminalLineKind.Error;
  text: string;
  stage: SearchStage | null;
  scope: TerminalLineScope;
};

/** Nobody came back, said in a way that points at the likely cause. */
export type TerminalEmptyLine = TerminalLineBase & {
  kind: TerminalLineKind.Empty;
  /** Which search produced this, so a later run knows it has yet to answer. */
  runIndex: number;
  text: string;
  /** A concrete next command, derived from the intent that actually ran. */
  hint: string | null;
};

/** One ranked person. `ordinal` is the N in `open N`, and is 1-based. */
export type TerminalResultLine = TerminalLineBase & {
  kind: TerminalLineKind.Result;
  ordinal: number;
  /** Which search produced this, so `open 3` means the newest run's third. */
  runIndex: number;
  result: SearchTerminalResult;
  /** This person's role candidates in the workspace, so a reload shows them without a round trip. */
  roleCandidates: CandidateRoleSummary[];
};

/** Anything the terminal can render, in one switchable union. */
export type SearchTerminalLine =
  | TerminalPromptLine
  | TerminalIntentLine
  | TerminalWarnLine
  | TerminalNoteLine
  | TerminalErrorLine
  | TerminalEmptyLine
  | TerminalResultLine;

/** One rendered `--lang=go` token, with the URL that removes it. */
export type SearchIntentToken = {
  facet: SearchIntentFacet;
  value: string;
  /** The literal flag text, which is also the link label. */
  label: string;
  removeHref: string;
  /** False for filters the pipeline parses but does not yet apply to anyone. */
  isApplied: boolean;
};

/** What one command the prompt understood asks the terminal to do. */
export type SearchTerminalAction =
  | { command: SearchTerminalCommand.Open; ordinal: number }
  | { command: SearchTerminalCommand.Close; ordinal: number }
  | { command: SearchTerminalCommand.Drop; drop: SearchIntentDrop }
  | { command: SearchTerminalCommand.Clear }
  | { command: SearchTerminalCommand.Help };

/** One line of prompt input, resolved into what the terminal should do with it. */
export type SearchTerminalInput =
  | { kind: TerminalInputKind.Query; query: string }
  | { kind: TerminalInputKind.Command; action: SearchTerminalAction };

/** Everything the terminal holds that is not in the URL. */
export type SearchTerminalState = {
  status: SearchTerminalStatus;
  lines: SearchTerminalLine[];
  draft: string;
  // The whole pipeline log collapses to this: one stage at a time, rendered as
  // one sentence that rewrites in place rather than as lines that pile up.
  /** The stage the status line reports; null before the first and after the last. */
  activeStage: SearchStage | null;
  // Line ids rather than ordinals: with earlier searches still on screen the
  // same ordinal exists several times, and an id cannot be ambiguous.
  /** An array rather than a Set, because the repo forbids mutating in place. */
  openLineIds: string[];
  /** Increments per search, so ids stay unique as runs pile up in one buffer. */
  runIndex: number;
};

/** Everything that can change the terminal's state. */
export type SearchTerminalDispatch =
  | { kind: TerminalDispatchKind.BeginRun; rawQuery: string }
  | {
      kind: TerminalDispatchKind.Stream;
      event: EventStreamClientEvent<SearchStreamMessage>;
    }
  | { kind: TerminalDispatchKind.Draft; draft: string }
  | { kind: TerminalDispatchKind.Command; action: SearchTerminalAction }
  | { kind: TerminalDispatchKind.ToggleEvidence; lineId: string }
  | {
      kind: TerminalDispatchKind.AddRoleCandidate;
      lineId: string;
      roleCandidate: CandidateRoleSummary;
    };

/** One search's output, gathered from the buffer for the results view. */
export type SearchRunView = {
  /** The run's prompt line id, stable for the life of the run. */
  id: string;
  rawQuery: string;
  intent: TerminalIntentLine | null;
  warnings: TerminalWarnLine[];
  results: TerminalResultLine[];
  empty: TerminalEmptyLine | null;
  failure: TerminalErrorLine | null;
  /** The settled summary and its footnote, in buffer order. */
  notes: TerminalNoteLine[];
};

/** The buffer split into search runs and the command log. */
export type SearchTerminalView = {
  runs: SearchRunView[];
  /** Command output, kept apart from the runs it was typed between. */
  commandLog: (TerminalNoteLine | TerminalErrorLine)[];
};

/** One segment of a result's score bar, as a share of the bar's width. */
export type SearchScoreBarSegment = {
  /** Null for the unfilled remainder of the track. */
  term: ScoreBreakdownTerm | null;
  share: number;
};

/** One row of the "Type a command" box. */
export type SearchCommandExample = {
  example: string;
  description: string;
};

// The role candidate page has the same four facts off a different row, and fabricating a
// whole SearchTerminalResult to reuse the helper would be a lie in a type.
/** The fields buildCandidateFacts reads, from a result or from a role candidate. */
export type CandidateFactsSource = Pick<
  SearchTerminalResult,
  "headline" | "location" | "yearsExperience" | "repositories"
>;
