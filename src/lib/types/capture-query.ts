import type {
  CaptureQueryResultKind,
  CaptureQueryUnavailableReason,
  CaptureViewSourceKind,
  CaptureWindowRangeKind,
  CaptureWindowRowKind,
} from "@/lib/enums/capture-query";
import type {
  AgentSpanRow,
  AgentTurnRow,
  CaptureAnnotationRow,
  CaptureCommitRow,
  CaptureModelAnnotationKind,
  CaptureRowSet,
  CodeChangeRow,
  HumanActionRow,
  MediaCoverageRow,
  StoredCaptureRow,
} from "@/lib/types/capture";
import type {
  SessionRecordMeta,
  SessionRecordStreamSource,
} from "@/lib/types/session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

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

/** Where one capture window row sits: its resolved span and how deep it nests under turns. */
type CaptureWindowRowPlacement = {
  startedAt: Date;
  /** The start again for a row that is a point or still open. */
  endedAt: Date;
  /** 0 for a top-level row; one more for each turn it sits inside. */
  depth: number;
};

/** One L1 row inside a capture window, tagged by its table. */
export type CaptureWindowRow = CaptureWindowRowPlacement &
  (
    | { kind: CaptureWindowRowKind.Turn; row: AgentTurnRow }
    | { kind: CaptureWindowRowKind.Span; row: AgentSpanRow }
    | { kind: CaptureWindowRowKind.CodeChange; row: CodeChangeRow }
    | { kind: CaptureWindowRowKind.HumanAction; row: HumanActionRow }
    | { kind: CaptureWindowRowKind.Commit; row: CaptureCommitRow }
    | { kind: CaptureWindowRowKind.MediaCoverage; row: MediaCoverageRow }
  );

/** Capture window rows as prompt text, and whether any were left out to fit. */
export type RenderedCaptureRows = {
  text: string;
  truncated: boolean;
  /** How many of the leading rows the text holds. */
  keptRowCount: number;
};
