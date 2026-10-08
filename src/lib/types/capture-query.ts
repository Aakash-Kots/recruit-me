import type {
  AgentTurnOutcome,
  CaptureMetricName,
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
  PromptIntent,
  RecordingObservationItem,
} from "@/lib/enums/capture";
import type {
  CaptureEvidenceKeyKind,
  CaptureEvidenceResolutionKind,
  CaptureNotWatchedReason,
  CaptureQueryResultKind,
  CaptureQueryUnavailableReason,
  CaptureSearchField,
  CaptureTurnVerification,
  CaptureViewSourceKind,
  CaptureWindowRangeKind,
  CaptureWindowRowKind,
  ResolvedEvidenceKind,
  WorkingWithAiKind,
} from "@/lib/enums/capture-query";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import type {
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import type { SubagentTypeCounts } from "@/lib/schemas";
import type { AssessmentEvidenceResolution } from "@/lib/types/assessment-evals";
import type {
  AgentSessionRow,
  AgentSpanRow,
  AgentTurnRow,
  CaptureAnnotationRow,
  CaptureBodyContents,
  CaptureCommitRow,
  CaptureModelAnnotationKind,
  CaptureRowSet,
  CodeChangeRow,
  HumanActionRow,
  MediaCoverageRow,
  PromptIntentLabel,
  RecordingObservationSaidAloudValue,
  RecordingObservationStepValue,
  RecordingObservationUnhookedAgentValue,
  RecordingObservationValue,
  RecordingObservationWindowValue,
  StoredCaptureRow,
} from "@/lib/types/capture";
import type {
  CaptureConfigChange,
  MidSessionSettingsChange,
} from "@/lib/types/harness";
import type {
  SessionRecordMeta,
  SessionRecordStreamSource,
} from "@/lib/types/session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// A sub-agent's session names the span that launched it, and that span its turn.
/** The rows that place a turn under the sub-agent launches above it, by id. */
export type TurnNesting = {
  turnById: ReadonlyMap<string, AgentTurnRow>;
  spanById: ReadonlyMap<string, AgentSpanRow>;
  sessionById: ReadonlyMap<string, AgentSessionRow>;
};

// The kind is carried so a reader can tell a run that labelled nothing from no run.
/** One completed model run a capture view sees the rows of. */
export type CaptureViewAnnotationRun = {
  id: string;
  kind: CaptureModelAnnotationKind;
};

/** Which rows a capture view is loaded from. */
export type CaptureViewSource = {
  kind: CaptureViewSourceKind.Record;
  sessionRecordId: string;
  /** The model runs whose rows the view sees; a reader passes exactly the runs it stores. */
  annotationRuns: readonly CaptureViewAnnotationRun[];
};

/** Where a loaded capture view's rows came from. */
export type CaptureViewOrigin = {
  kind: CaptureViewSourceKind.Record;
  sessionRecordId: string;
};

/** One scope's L1 rows and the annotations its reader may see, whatever they were loaded from. */
export type CaptureView = {
  scopeId: string;
  meta: SessionRecordMeta;
  sources: SessionRecordStreamSource[];
  rows: CaptureRowSet;
  annotations: StoredCaptureRow<CaptureAnnotationRow>[];
  annotationRuns: readonly CaptureViewAnnotationRun[];
  origin: CaptureViewOrigin;
};

/** Why a capture query could not answer, with the sentence the reader relays. */
export type CaptureQueryUnavailable = {
  kind: CaptureQueryResultKind.Unavailable;
  reason: CaptureQueryUnavailableReason;
  sentence: string;
};

/** A capture query's answer, or why the record can't give one. */
export type CaptureQueryResult<Value> =
  | { kind: CaptureQueryResultKind.Available; value: Value }
  | CaptureQueryUnavailable;

/** A stretch of wall-clock time a capture window covers, both ends included. */
export type CaptureTimeRange = {
  kind: CaptureWindowRangeKind.Time;
  from: Date;
  to: Date;
};

/** A capture window from one turn's start to another's end, both by `E:` key. */
export type CaptureTurnRange = {
  kind: CaptureWindowRangeKind.Turns;
  fromTurnKey: string;
  /** Null reads the from turn alone. */
  toTurnKey: string | null;
};

/** How a capture window's stretch is given: by time or by turns. */
export type CaptureWindowRange = CaptureTimeRange | CaptureTurnRange;

/** Which optional lanes a capture window's rows include. */
export type CaptureWindowInclude = {
  /** Recording observation items and not-watched stretches, beside the L1 rows. */
  observations: boolean;
};

/** Which optional texts rendered capture rows carry. */
export type CaptureRenderInclude = {
  /** A code change's patch below its line, clipped to what's left of the budget. */
  patches: boolean;
  /** A check span's output tail below its line. */
  checkOutput: boolean;
};

/** The fields every recording observation item carries, whatever its value. */
type CaptureObservationItemFields = {
  /** The annotation row's id, which its `O:` key carries. */
  id: string;
  itemKey: string | null;
  /** The `E:` key of the turn the item names, if any. */
  subjectKey: string | null;
  quote: string | null;
  rangeStart: Date;
  rangeEnd: Date;
};

/** One recording observation row narrowed from its stored jsonb, discriminated on `item`. */
export type CaptureObservationItem = CaptureObservationItemFields &
  RecordingObservationValue;

/** One watched recording window. */
export type CaptureObservationWindow = CaptureObservationItemFields &
  RecordingObservationWindowValue;

/** One stretch of on-screen work. */
export type CaptureObservationStep = CaptureObservationItemFields &
  RecordingObservationStepValue;

/** One moment of AI use on screen that the telemetry doesn't show. */
export type CaptureObservationUnhookedAgent = CaptureObservationItemFields &
  RecordingObservationUnhookedAgentValue;

/** One quote of the candidate's speech. */
export type CaptureObservationSaidAloud = CaptureObservationItemFields &
  RecordingObservationSaidAloudValue;

/** A stretch of a capture window that no observed recording window covers. */
export type CaptureNotWatchedStretch = {
  id: string;
  reason: CaptureNotWatchedReason;
  startedAt: Date;
  endedAt: Date;
};

/** Where one capture window row sits: its resolved span and how deep it nests under turns. */
type CaptureWindowRowPlacement = {
  startedAt: Date;
  /** The start again for a row that is a point or still open. */
  endedAt: Date;
  /** 0 for a top-level row; one more for each turn it sits inside. */
  depth: number;
};

/** One L1 row or observation lane row inside a capture window, tagged by its source. */
export type CaptureWindowRow = CaptureWindowRowPlacement &
  (
    | { kind: CaptureWindowRowKind.Turn; row: AgentTurnRow }
    | { kind: CaptureWindowRowKind.Span; row: AgentSpanRow }
    | { kind: CaptureWindowRowKind.CodeChange; row: CodeChangeRow }
    | { kind: CaptureWindowRowKind.HumanAction; row: HumanActionRow }
    | { kind: CaptureWindowRowKind.Commit; row: CaptureCommitRow }
    | { kind: CaptureWindowRowKind.MediaCoverage; row: MediaCoverageRow }
    | {
        kind: CaptureWindowRowKind.ObservationStep;
        row: CaptureObservationStep;
      }
    | {
        kind: CaptureWindowRowKind.ObservationUnhookedAgent;
        row: CaptureObservationUnhookedAgent;
      }
    | {
        kind: CaptureWindowRowKind.ObservationSaidAloud;
        row: CaptureObservationSaidAloud;
      }
    | { kind: CaptureWindowRowKind.NotWatched; row: CaptureNotWatchedStretch }
  );

/** A capture window row with a citation key: every row but a not-watched stretch. */
export type CaptureKeyedWindowRow = Exclude<
  CaptureWindowRow,
  { kind: CaptureWindowRowKind.NotWatched }
>;

/** A keyed window row a capture evidence ref can name; a commit's `C:` key is the legacy resolver's. */
export type CaptureResolvableWindowRow = Exclude<
  CaptureKeyedWindowRow,
  { kind: CaptureWindowRowKind.Commit }
>;

/** Capture window rows as prompt text, and whether any were left out to fit. */
export type RenderedCaptureRows = {
  text: string;
  truncated: boolean;
  /** How many of the leading rows the text holds. */
  keptRowCount: number;
  /** The cursor of the first row left out, or null when none was. */
  nextCursor: string | null;
};

/** One row's sort position, which a capture query cursor encodes. */
export type CaptureQueryPosition = {
  atMs: number;
  /** The row kind's rank at one instant. */
  rank: number;
  id: string;
};

/** What a capture evidence key points at. */
export type CaptureEvidenceRef = {
  kind: CaptureEvidenceKeyKind;
  id: string;
};

/** Which turns a turn list keeps; every set field must match. */
export type CaptureTurnFilter = {
  /** An `S:` key; a sub-agent's session lists its own turns only. */
  agentSessionKey: string | null;
  from: Date | null;
  to: Date | null;
  outcomes: readonly AgentTurnOutcome[] | null;
  intents: readonly PromptIntent[] | null;
  pathTouched: string | null;
  planMode: boolean | null;
  verification: CaptureTurnVerification | null;
  /** A failed check by anyone between the turn's end and its session's next prompt. */
  failedVerificationAfter: boolean | null;
};

/** What one turn did, counted. */
export type CaptureTurnCounts = {
  spans: number;
  changesLanded: number;
  changesRejected: number;
  checks: number;
  checksFailed: number;
};

/** One turn in a turn list. */
export type CaptureTurnListItem = {
  key: string;
  sessionKey: string;
  /** The turn whose span launched this turn's sub-agent, or null for a top-level prompt. */
  parentTurnKey: string | null;
  startedAt: Date;
  endedAt: Date | null;
  outcome: AgentTurnOutcome;
  intent: PromptIntentLabel | null;
  planMode: boolean;
  promptSha256: string;
  counts: CaptureTurnCounts;
  /** This item's own position, so a caller cutting the page here can resume at it. */
  cursor: string;
};

/** One page of a turn list. */
export type CaptureTurnPage = {
  items: CaptureTurnListItem[];
  nextCursor: string | null;
  /** Every match, before paging. */
  totalCount: number;
};

/** One code change in a change list. */
export type CaptureChangeListItem = {
  key: string;
  path: string;
  origin: CodeChangeOrigin;
  attributionBasis: CodeChangeAttributionBasis;
  status: CodeChangeStatus;
  linesAdded: number;
  linesRemoved: number;
  keptLines: number | null;
  rewrittenLines: number | null;
  revertedLines: number | null;
  proposedAt: Date | null;
  resolvedAt: Date | null;
  turnKey: string | null;
  /** The turn's prompt, for a preview; null with no turn. */
  promptSha256: string | null;
  /** This item's own position, so a caller cutting the page here can resume at it. */
  cursor: string;
};

/** One page of a change list. */
export type CaptureChangePage = {
  items: CaptureChangeListItem[];
  nextCursor: string | null;
  /** Every match, before paging. */
  totalCount: number;
};

/** The leading list items that fit a tool result's budget, and where the next page starts. */
export type FittedCaptureQueryPage<Item> = {
  items: Item[];
  nextCursor: string | null;
};

/** One text in a capture view that matched a search. */
export type CaptureSearchHit = {
  key: string;
  field: CaptureSearchField;
  at: Date;
  snippet: string;
};

/** A capture search's leading hits, and whether more matched. */
export type CaptureSearchResults = {
  hits: CaptureSearchHit[];
  truncated: boolean;
};

/** The fields every found capture evidence key carries. */
type CaptureFoundEvidenceFields = {
  key: string;
  foundIn: CaptureViewSourceKind;
  startedAt: Date;
  endedAt: Date | null;
};

/** An `S:` key: one agent session or sub-agent. */
export type CaptureSessionEvidence = CaptureFoundEvidenceFields & {
  kind: CaptureEvidenceResolutionKind.Session;
  provider: AgentProviderKind;
  subagentType: string | null;
  /** The turn whose span launched this sub-agent, or null for a top-level session. */
  parentTurnKey: string | null;
  turnCount: number;
};

/** An `E:` or `R:` key, read as its window line. */
export type CaptureRowEvidence = CaptureFoundEvidenceFields & {
  kind:
    | CaptureEvidenceResolutionKind.Turn
    | CaptureEvidenceResolutionKind.Span
    | CaptureEvidenceResolutionKind.HumanAction
    | CaptureEvidenceResolutionKind.Media;
  line: string;
};

/** A `D:` key, read as its window line, with the turn that made it. */
export type CaptureCodeChangeEvidence = CaptureFoundEvidenceFields & {
  kind: CaptureEvidenceResolutionKind.CodeChange;
  line: string;
  turnKey: string | null;
};

/** An `O:` key: one recording observation item. */
export type CaptureObservationEvidence = CaptureFoundEvidenceFields & {
  kind: CaptureEvidenceResolutionKind.Observation;
  item: RecordingObservationItem;
  line: string;
  /** Where to watch the moment in the recording; null once the footage is deleted. */
  watchAt: Date | null;
};

/** A well-formed capture key the view holds no row for. */
export type CaptureMissingEvidence = {
  kind: CaptureEvidenceResolutionKind.Missing;
  key: string;
};

/** What one capture evidence key names in a capture view. */
export type CaptureEvidenceResolution =
  | CaptureSessionEvidence
  | CaptureRowEvidence
  | CaptureCodeChangeEvidence
  | CaptureObservationEvidence
  | CaptureMissingEvidence;

/** One evidence key resolved by the capture view, or by the GitHub resolver. */
export type ResolvedEvidence =
  | {
      kind: ResolvedEvidenceKind.Capture;
      resolution: CaptureEvidenceResolution;
    }
  | {
      kind: ResolvedEvidenceKind.Github;
      resolution: AssessmentEvidenceResolution;
    };

/** An attempt's newest ready session record. */
export type LatestReadyRecord = {
  id: string;
  builtAt: Date;
};

/** A rule metric whose frozen value is one number. */
export type CaptureNumericMetricName = Exclude<
  CaptureMetricName,
  CaptureMetricName.SubagentTypeCounts
>;

// A missing name is a metric no stream could see; a null value is one a stream
// could see but had nothing to divide by. Readers render the two differently.
/** A session record's frozen rule metrics by name. */
export type CaptureMetricValues = Partial<
  Record<CaptureNumericMetricName, number | null>
> & {
  [CaptureMetricName.SubagentTypeCounts]?: SubagentTypeCounts | null;
};

/** What resolving how an attempt's capture renders reads. */
export type ResolveWorkingWithAiKindInput = {
  audience: DashboardAudience;
  status: AssessmentStatus;
  /** True when the attempt has a capture scope with at least one stream. */
  hasCapture: boolean;
  hasReadyRecord: boolean;
};

/** One prompt the candidate sent, as the timeline and the recording markers read it. */
export type WorkingWithAiPrompt = {
  /** The turn's `E:` key. */
  turnKey: string;
  startedAt: Date;
  text: string;
  textTruncated: boolean;
  charCount: number;
  wordCount: number;
  /** Since the previous prompt in the same session; null for a session's first. */
  msSincePreviousPrompt: number | null;
  /** Since the previous turn in the same session ended; null when none had. */
  msSincePreviousTurnEnd: number | null;
};

/** What turning a record's turns into its prompt timeline reads. */
export type ToWorkingWithAiPromptsInput = {
  turns: readonly AgentTurnRow[];
  /** The prompt bodies by sha256. */
  bodies: CaptureBodyContents;
};

/** What reading a record's coverage note reads. */
export type ToWorkingWithAiCoverageInput = {
  disclosureVersion: number;
  sources: readonly SessionRecordStreamSource[];
  spans: readonly Pick<AgentSpanRow, "detail" | "startedAt">[];
  captureConfigChange: CaptureConfigChange | null;
};

/** What the coverage note says about how much a record's capture could see. */
export type WorkingWithAiCoverage = {
  /** The latest commit that changed the committed capture configuration, or null. */
  captureConfigChange: CaptureConfigChange | null;
  midSessionSettingsChange: MidSessionSettingsChange | null;
  /** True when a hooks stream ran under a snapshot disclosure but no working-tree snapshot ever arrived. */
  snapshotsUnavailable: boolean;
};

// A union, not one optional-laden shape: a candidate mid-attempt is
// PendingSubmission, never an Available with everything nulled.
/** How an attempt's "how they worked" section renders for one audience. */
export type WorkingWithAi =
  | { kind: WorkingWithAiKind.NoCapture }
  | { kind: WorkingWithAiKind.PendingSubmission }
  | {
      kind: WorkingWithAiKind.InProgress;
      /** Prompts that reached the agent, counted from live L1. */
      promptCount: number;
      /** The newest event any stream received; null before the first. */
      lastEventAt: Date | null;
    }
  | { kind: WorkingWithAiKind.Processing }
  | {
      kind: WorkingWithAiKind.Available;
      metrics: CaptureMetricValues;
      coverage: WorkingWithAiCoverage;
      prompts: WorkingWithAiPrompt[];
      recordBuiltAt: Date;
    };

/** The "how they worked" section once a session record has been built. */
export type AvailableWorkingWithAi = Extract<
  WorkingWithAi,
  { kind: WorkingWithAiKind.Available }
>;
