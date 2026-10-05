import type {
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
} from "@/lib/enums/assessments";
import type { CaptureCapability, CaptureSource } from "@/lib/enums/capture";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import type { CaptureBodyRefs, SnapshotManifestFile } from "@/lib/schemas";
import type {
  AssessmentEvalMilestoneAt,
  RecordingEvalStamp,
} from "@/lib/types/assessment-evals";
import type { RecordingPlaybackTake } from "@/lib/types/assessment-recordings";
import type {
  CaptureRowSet,
  StoredCaptureRow,
  StoredEnumValue,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The attempt a session record froze, and the versions and close it was built at. */
export type SessionRecordMeta = {
  scopeId: string;
  assessmentId: string;
  headSha: string;
  kind: AssessmentKind;
  environment: AssessmentEnvironment | null;
  format: AssessmentFormat;
  startedAt: Date;
  endedAt: Date;
  dueAt: Date | null;
  submittedAt: Date | null;
  /** When ingest closed for the scope. */
  cutoffAt: Date;
  disclosureVersion: number;
  recordVersion: number;
  projectorVersion: number;
  milestones: AssessmentEvalMilestoneAt[];
};

/** One capture stream as the record froze it, with a digest of the events its rows were projected from. */
export type SessionRecordStreamSource = {
  streamId: string;
  source: CaptureSource;
  provider: AgentProviderKind | null;
  sourceKey: string | null;
  capabilities: CaptureCapability[];
  eventCount: number;
  projectedEventCount: number;
  /** sha256 over the events up to `projectedEventCount`, in ingest order. */
  inputDigest: string;
};

/** How much of one external input the last projection read, beside how much exists. */
export type SessionRecordInputCount = {
  /** Null when no projection has run. */
  projected: number | null;
  live: number;
};

/** What every part of a session record was built from. */
export type SessionRecordSources = {
  streams: SessionRecordStreamSource[];
  recordingSegments: SessionRecordInputCount;
  commits: SessionRecordInputCount;
};

/** The attempt's work-session recording as it stood at the freeze. */
export type SessionRecordRecording = {
  required: boolean;
  stamp: RecordingEvalStamp;
  takes: RecordingPlaybackTake[];
};

// The row parts keep CaptureRowSet's names, so every rule feature reads a
// record exactly as it reads live L1.
/** One attempt's L1 rows frozen once ingest closed, each part ordered by start, then id. */
export type SessionRecord = CaptureRowSet & {
  meta: SessionRecordMeta;
  sources: SessionRecordSources;
  recording: SessionRecordRecording;
};

/** A value as jsonb hands it back: dates as ISO strings and enums as their literals. */
export type StoredJson<Value> = Value extends Date
  ? string
  : Value extends readonly (infer Item)[]
    ? StoredJson<Item>[]
    : Value extends object
      ? { [Field in keyof Value]: StoredJson<Value[Field]> }
      : StoredEnumValue<Value>;

/** A session record as its jsonb column stores it. */
export type StoredSessionRecord = StoredJson<SessionRecord>;

/** How many rows each part of a session record holds. */
export type SessionRecordPartCounts = {
  [Part in keyof CaptureRowSet]: number;
};

/** Every L1 row of one scope as drizzle selects return them. */
export type StoredCaptureRowSet = {
  [Part in keyof CaptureRowSet]: StoredCaptureRow<
    CaptureRowSet[Part][number]
  >[];
};

/** One capture event as an input digest reads it: identity and the hashes it names, never its payload. */
export type SessionRecordDigestEvent = {
  id: string;
  streamId: string;
  ingestOrdinal: number;
  bodyRefs: CaptureBodyRefs;
  /** A snapshot window's manifest; empty for every other event. */
  files: SnapshotManifestFile[];
};

/** One stream's event digest input, cut at the watermark its projection stamped. */
export type StreamInputDigestInput = {
  events: readonly SessionRecordDigestEvent[];
  projectedEventCount: number;
};

/** One capture stream as the record load reads it. */
export type SessionRecordStreamRow = {
  id: string;
  source: CaptureSource;
  provider: AgentProviderKind | null;
  sourceKey: string | null;
  capabilities: CaptureCapability[];
  eventCount: number;
  projectedEventCount: number;
};

/** Everything one session record freezes, read in one snapshot. */
export type SessionRecordInputs = {
  meta: SessionRecordMeta;
  streams: SessionRecordStreamRow[];
  events: SessionRecordDigestEvent[];
  rows: StoredCaptureRowSet;
  recordingSegments: SessionRecordInputCount;
  commits: SessionRecordInputCount;
  recording: SessionRecordRecording;
};

/** A session record's build claim: the row to build, or the ready one to reuse. */
export type SessionRecordClaim = {
  sessionRecordId: string;
  scopeId: string;
  isReady: boolean;
  /** ISO, since the claim crosses a step. */
  cutoffAt: string;
};

/** A ready session record with the scope it froze. */
export type LoadedSessionRecord = {
  id: string;
  scopeId: string;
  record: SessionRecord;
};
