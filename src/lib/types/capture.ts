import type {
  AssessmentRecordingStream,
  RecordingGapReason,
} from "@/lib/enums/assessment-recordings";
import type {
  AgentSpanKind,
  AgentSpanOutcome,
  AgentTurnOutcome,
  CaptureAnnotationKind,
  CaptureAnnotationProducer,
  CaptureBodyField,
  CaptureCapability,
  CaptureEventKind,
  CaptureEventPageDirection,
  CaptureFileContentKind,
  CaptureMetricName,
  CaptureScopeKind,
  CaptureSource,
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
  HumanActionKind,
  PromptIntent,
  PromptScope,
  RecordingObservationItem,
  VerificationCategory,
} from "@/lib/enums/capture";
import type {
  ClaudePermissionMode,
  ClaudeSessionStartSource,
  ClaudeStopFailureKind,
} from "@/lib/enums/harness";
import type {
  ObservationVisibility,
  ObservedActivity,
  ObservedApp,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import type {
  AgentSpanDetail,
  CaptureBodyRefs,
  CaptureHookPayload,
  ExtensionCapturePayload,
  SnapshotWindowPayload,
  SubagentTypeCounts,
  TranscriptCapturePayload,
} from "@/lib/schemas";
import type {
  RecordingGapView,
  RecordingPlaybackTake,
} from "@/lib/types/assessment-recordings";
import type { CountedCommitFlags } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The large texts one capture event carries, by field, before they are hashed into bodies. */
export type CaptureEventBodies = Partial<Record<CaptureBodyField, string>>;

/** One large capture text as stored, keyed by the sha256 of its content. */
export type CaptureBody = {
  sha256: string;
  content: string;
};

/** What any capture source's payload can be, by its event kind. */
export type CaptureEventPayload =
  | CaptureHookPayload
  | SnapshotWindowPayload
  | TranscriptCapturePayload
  | ExtensionCapturePayload;

/** One raw event ready to append to a capture stream, before its ids are derived. */
export type CaptureEventInput = {
  /** The source's natural key for the event, unique within its stream. */
  seq: string;
  kind: CaptureEventKind;
  payloadVersion: number;
  payload: CaptureEventPayload;
  bodies: CaptureEventBodies;
  emitterOccurredAt: Date | null;
  sentAt: Date | null;
  receivedAt: Date;
  occurredAt: Date;
};

/** One event's emitter-clock time and the server-clock facts that correct it. */
export type CorrectEventOccurredAtInput = {
  occurredAt: Date;
  sentAt: Date;
  receivedAt: Date;
  /** Nothing in a session legitimately happened before the candidate accepted. */
  acceptedAt: Date;
};

/** One file version a snapshot upload carried, its git sha already verified against its bytes. */
export type CaptureFileVersionInput =
  | {
      gitSha: string;
      byteSize: number;
      contentKind: CaptureFileContentKind.Text;
      /** The redacted text. */
      content: string;
    }
  | {
      gitSha: string;
      byteSize: number;
      contentKind: CaptureFileContentKind.Binary;
    };

/** A hook payload trimmed for capture, and the large texts kept beside it as bodies. */
export type HookCapturePayload = {
  payload: CaptureHookPayload;
  bodies: CaptureEventBodies;
};

/** An assessment attempt as the subject of a capture scope. */
export type AssessmentCaptureSubject = {
  kind: CaptureScopeKind.Assessment;
  assessmentId: string;
};

/** A recorded follow-up as the subject of a capture scope. */
export type FollowUpCaptureSubject = {
  kind: CaptureScopeKind.FollowUp;
  followUpId: string;
};

/** What a capture scope belongs to; each subject has at most one scope. */
export type CaptureScopeSubject =
  | AssessmentCaptureSubject
  | FollowUpCaptureSubject;

/** An event's place in its scope's log, newest first, which a page steps from. */
export type CaptureEventCursor = {
  occurredAt: Date;
  id: string;
};

/** One step of the events page: the events older or newer than a cursor. */
export type CaptureEventPageRequest = {
  direction: CaptureEventPageDirection;
  cursor: CaptureEventCursor;
};

/** Which slice of a scope's capture events the business event log shows. */
export type CaptureEventLogFilter = {
  streamId: string | null;
  kind: CaptureEventKind | null;
};

/** What a capture scope was opened under, as the event log heads it. */
export type CaptureScopeSummary = {
  disclosureVersion: number;
  startedAt: Date;
  endedAt: Date | null;
};

/** One capture stream as the business event log lists it. */
export type CaptureStreamView = {
  id: string;
  source: CaptureSource;
  provider: AgentProviderKind | null;
  sourceKey: string | null;
  capabilities: CaptureCapability[];
  eventCount: number;
  firstEventAt: Date | null;
  lastEventAt: Date | null;
};

/** How many of a scope's capture events one kind accounts for. */
export type CaptureEventKindCount = {
  kind: CaptureEventKind;
  count: number;
};

/** One stored capture event as the business event log renders it. */
export type CaptureEventView = {
  id: string;
  streamId: string;
  source: CaptureSource;
  kind: CaptureEventKind;
  occurredAt: Date;
  /** The large texts stored beside it as bodies, by field. */
  bodyFields: CaptureBodyField[];
  payload: CaptureEventPayload;
};

/** One page of an assessment's capture events, beside its streams and how they split. */
export type BusinessCaptureEventLog = {
  /** Null until the attempt is accepted, when its scope opens. */
  scope: CaptureScopeSummary | null;
  streams: CaptureStreamView[];
  /** Over the filtered stream's events, or every stream's, whatever the kind filter. */
  kindCounts: CaptureEventKindCount[];
  totalCount: number;
  matchingCount: number;
  events: CaptureEventView[];
  /** Null at the newest end of the log. */
  newerCursor: CaptureEventCursor | null;
  /** Null at the oldest end of the log. */
  olderCursor: CaptureEventCursor | null;
};

/** One payload field as the business event log prints it. */
export type CaptureEventPayloadEntry = {
  key: string;
  value: string;
};

/** One prompt's intent label, as a `prompt_intent` annotation stores it. */
export type PromptIntentLabel = {
  intent: PromptIntent;
  scope: PromptScope;
};

/** One watched recording window; a stretch it covers with no step rows was seen and quiet. */
export type RecordingObservationWindowValue = {
  item: RecordingObservationItem.Window;
  outcome: RecordingObservationWindowOutcome;
  /** Null for a failed window, which the model never answered. */
  visibility: ObservationVisibility | null;
  segmentCount: number;
};

/** One stretch of on-screen work inside a watched window. */
export type RecordingObservationStepValue = {
  item: RecordingObservationItem.Step;
  app: ObservedApp;
  activity: ObservedActivity;
  description: string;
};

/** AI use on screen that the window's telemetry doesn't show. */
export type RecordingObservationUnhookedAgentValue = {
  item: RecordingObservationItem.UnhookedAgent;
  tool: string;
  description: string;
};

/** Speech about the work; the words are the row's `quote`. */
export type RecordingObservationSaidAloudValue = {
  item: RecordingObservationItem.SaidAloud;
};

/** The value of one `recording_observation` row. */
export type RecordingObservationValue =
  | RecordingObservationWindowValue
  | RecordingObservationStepValue
  | RecordingObservationUnhookedAgentValue
  | RecordingObservationSaidAloudValue;

/** The jsonb value of an annotation whose answer isn't one number. */
export type CaptureAnnotationValue =
  | SubagentTypeCounts
  | PromptIntentLabel
  | RecordingObservationValue;

// The L1 rows as the projector builds them. They mirror the tables' selects
// (a type test pins them) so `src/lib/` never imports the schema.
/** One projected agent session or sub-agent. */
export type AgentSessionRow = {
  id: string;
  scopeId: string;
  projectorVersion: number;
  provider: AgentProviderKind;
  providerSessionId: string;
  parentSessionId: string | null;
  parentSpanId: string | null;
  subagentType: string | null;
  startSource: ClaudeSessionStartSource | null;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheCreationTokens: number | null;
  startedAt: Date;
  endedAt: Date | null;
};

/** One projected prompt and everything up to the hook that closed it. */
export type AgentTurnRow = {
  id: string;
  scopeId: string;
  projectorVersion: number;
  sessionId: string;
  ordinal: number;
  promptSha256: string;
  promptChars: number;
  promptTruncated: boolean;
  expandedCommand: string | null;
  permissionMode: ClaudePermissionMode | null;
  outcome: AgentTurnOutcome;
  failureKind: ClaudeStopFailureKind | null;
  startedAt: Date;
  endedAt: Date | null;
  finalReplySha256: string | null;
  finalReplyTruncated: boolean;
  planSha256: string | null;
  planTruncated: boolean;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheCreationTokens: number | null;
  thinkingBlockCount: number | null;
  thinkingChars: number | null;
};

/** The texts an agent turn holds by sha256 once stored. */
export type AgentTurnTexts = {
  promptText: string;
  finalReply: string | null;
  planText: string | null;
};

/** An agent turn as the projector builds it, before its texts are hashed into bodies. */
export type ProjectedAgentTurnRow = Omit<
  AgentTurnRow,
  "promptSha256" | "finalReplySha256" | "planSha256"
> &
  AgentTurnTexts;

/** One projected tool call, permission, sub-agent launch or other in-turn event. */
export type AgentSpanRow = {
  id: string;
  scopeId: string;
  projectorVersion: number;
  turnId: string | null;
  sessionId: string;
  parentSpanId: string | null;
  kind: AgentSpanKind;
  toolName: string | null;
  toolUseId: string | null;
  targetPaths: string[];
  outcome: AgentSpanOutcome | null;
  verificationCategory: VerificationCategory | null;
  startedAt: Date;
  endedAt: Date | null;
  detail: AgentSpanDetail;
};

/** One projected file change, from an agent edit or a snapshot window. */
export type CodeChangeRow = {
  id: string;
  scopeId: string;
  projectorVersion: number;
  origin: CodeChangeOrigin;
  attributionBasis: CodeChangeAttributionBasis;
  candidateSpanIds: string[] | null;
  status: CodeChangeStatus;
  path: string;
  turnId: string | null;
  spanId: string | null;
  sessionId: string | null;
  patchSha256: string;
  proposedPatchSha256: string | null;
  /** The file's whole text before the change; null when unknown or binary. */
  beforeSha256: string | null;
  /** The file's whole text after the change; null when unknown or binary. */
  afterSha256: string | null;
  patchTruncated: boolean;
  linesAdded: number;
  linesRemoved: number;
  keptLines: number | null;
  rewrittenLines: number | null;
  revertedLines: number | null;
  proposedAt: Date | null;
  resolvedAt: Date | null;
};

/** The patches and file texts a code change holds by sha256 once stored. */
export type CodeChangeTexts = {
  patch: string;
  proposedPatch: string | null;
  beforeContent: string | null;
  afterContent: string | null;
};

/** A code change as the projector builds it, before its texts are hashed into bodies. */
export type ProjectedCodeChangeRow = Omit<
  CodeChangeRow,
  "patchSha256" | "proposedPatchSha256" | "beforeSha256" | "afterSha256"
> &
  CodeChangeTexts;

/** One projected counted candidate commit. */
export type CaptureCommitRow = {
  id: string;
  scopeId: string;
  projectorVersion: number;
  sha: string;
  message: string;
  authoredAt: Date;
  committedAt: Date;
  linesAdded: number;
  linesRemoved: number;
  filesChanged: number | null;
  afterDeadline: boolean;
};

/** One projected covered stretch or gap of one recording stream. */
export type MediaCoverageRow = {
  id: string;
  scopeId: string;
  projectorVersion: number;
  recordingId: string;
  stream: AssessmentRecordingStream;
  covered: boolean;
  gapReason: RecordingGapReason | null;
  startedAt: Date;
  endedAt: Date;
};

/** One projected thing the candidate did in their editor. */
export type HumanActionRow = {
  id: string;
  scopeId: string;
  projectorVersion: number;
  kind: HumanActionKind;
  path: string | null;
  command: string | null;
  exitCode: number | null;
  verificationCategory: VerificationCategory | null;
  startedAt: Date;
  endedAt: Date | null;
  durationMs: number | null;
};

/** The annotation kinds a model labels, each in runs of its own. */
export type CaptureModelAnnotationKind =
  | CaptureAnnotationKind.PromptIntent
  | CaptureAnnotationKind.RecordingObservation;

/** One frozen rule value or one model label; `created_at` is the database's, so a recompute never diffs on it. */
export type CaptureAnnotationRow = {
  id: string;
  scopeId: string;
  /** The session record a frozen value or a label belongs to. */
  sessionRecordId: string;
  /** The labelling run a model row came from; null for a rule row. */
  runId: string | null;
  subjectKey: string | null;
  kind: CaptureAnnotationKind;
  producer: CaptureAnnotationProducer;
  version: number;
  metricName: CaptureMetricName | null;
  valueNumeric: number | null;
  value: CaptureAnnotationValue | null;
  /** The span a model label rests on; null for a rule row or an unclear label. */
  quote: string | null;
  /** The stretch a recording observation covers; null on every other kind. */
  rangeStart: Date | null;
  rangeEnd: Date | null;
  /** A recording observation's key within its run, such as `W3.2`; null on every other kind. */
  itemKey: string | null;
};

/** A string enum read back from Postgres: its literal values, not the enum. */
export type StoredEnumValue<Value> = Value extends string ? `${Value}` : Value;

// A select types a pgEnum column as its literal union, so the rows a load reads
// are this shape, and the pure rows are assignable to it.
/** An L1 row as a drizzle select returns it. */
export type StoredCaptureRow<Row> = {
  [Field in keyof Row]: StoredEnumValue<Row[Field]>;
};

/** Every L1 row of one scope, one array per table. */
export type CaptureRowSet = {
  sessions: AgentSessionRow[];
  turns: AgentTurnRow[];
  spans: AgentSpanRow[];
  codeChanges: CodeChangeRow[];
  commits: CaptureCommitRow[];
  mediaCoverage: MediaCoverageRow[];
  humanActions: HumanActionRow[];
};

/** Capture body contents by sha256. */
export type CaptureBodyContents = ReadonlyMap<string, string>;

/** The fields that decide whether a change's stored patch is readable. */
export type PatchReadabilityFields = Pick<CodeChangeRow, "patchTruncated" | "path">;

/** The fields that place a code change in time order. */
export type CodeChangeOrderFields = Pick<
  CodeChangeRow,
  "id" | "resolvedAt" | "proposedAt"
>;

/** One unified-diff hunk's added and removed lines, without their `+`/`-` markers. */
export type PatchHunkLines = {
  added: string[];
  removed: string[];
};

/** A scope's captured file texts by git blob sha; null for a binary file. */
export type CaptureFileContents = ReadonlyMap<string, string | null>;

/** A scope's projected L1 rows, and every body their sha256 columns name. */
export type ProjectedScope = {
  rows: CaptureRowSet;
  bodies: CaptureBodyContents;
  /** How many of each transcript stream's events matched no turn. */
  unmatchedCountByStreamId: Record<string, number>;
};

/** A scope's turns and code changes with their texts hashed into bodies. */
export type ExternalizedProjectionBodies = {
  turns: AgentTurnRow[];
  codeChanges: CodeChangeRow[];
  bodies: CaptureBodyContents;
};

/** The one field every L1 row shares, all that sorting and diffing need. */
export type CaptureRowIdentity = {
  id: string;
};

/** Every L1 row of one scope as drizzle selects return them. */
export type StoredCaptureRowSet = {
  [Part in keyof CaptureRowSet]: StoredCaptureRow<
    CaptureRowSet[Part][number]
  >[];
};

/** The capture scope fields the projector reads. */
export type ProjectedCaptureScope = {
  id: string;
  kind: CaptureScopeKind;
  startedAt: Date;
  /** Null while the scope still takes work. */
  endedAt: Date | null;
};

/** The capture stream fields the projector reads. */
export type ProjectedCaptureStream = {
  id: string;
  source: CaptureSource;
  provider: AgentProviderKind | null;
  sourceKey: string | null;
  capabilities: CaptureCapability[];
};

/** A capture stream row as a select reads it, before its enums are narrowed. */
export type StoredCaptureStream = {
  id: string;
  source: string;
  provider: string | null;
  sourceKey: string | null;
  capabilities: string[];
};

/** The capture event fields the projector reads. */
export type ProjectedCaptureEvent = {
  id: string;
  streamId: string;
  seq: string;
  kind: CaptureEventKind;
  payload: CaptureEventPayload;
  bodyRefs: CaptureBodyRefs;
  occurredAt: Date;
};

/** A projected capture event whose payload is an agent hook's. */
export type ProjectedHookEvent = {
  id: string;
  streamId: string;
  seq: string;
  kind: CaptureEventKind;
  payload: CaptureHookPayload;
  bodyRefs: CaptureBodyRefs;
  occurredAt: Date;
};

/** A scope's projected agent sessions, and which one each hook event belongs to. */
export type ProjectedAgentSessions = {
  rows: AgentSessionRow[];
  /** A sub-agent's hooks map to its own session, every other hook to its stream's. */
  sessionIdByEventId: ReadonlyMap<string, string>;
  /** Each `agent_hooks` stream's top-level session, which owns every turn on it. */
  topSessionIdByStreamId: ReadonlyMap<string, string>;
};

/** A scope's projected turns, and which turn each hook event happened in. */
export type ProjectedAgentTurns = {
  rows: ProjectedAgentTurnRow[];
  /** Absent for a hook outside every turn, or one on no session. */
  turnIdByEventId: ReadonlyMap<string, string>;
  /** The `prompt_id` each turn's prompt hook carried, for turns whose hook had one. */
  promptIdByTurnId: ReadonlyMap<string, string>;
};

/** A scope's sessions, turns and spans once its transcripts are folded in. */
export type ProjectedTranscript = {
  sessions: AgentSessionRow[];
  turns: ProjectedAgentTurnRow[];
  spans: AgentSpanRow[];
  /** How many of each transcript stream's events matched no turn. */
  unmatchedCountByStreamId: Record<string, number>;
};

/** A `PermissionDenied` hook, waiting to pair with the request it answers. */
export type PermissionDenial = {
  eventId: string;
  sessionId: string;
  toolName: string;
  targetPaths: string[];
  occurredAt: Date;
  reason: string | null;
};

/** What one edit hook says about its change, before a tool use's hooks are folded. */
export type ObservedEditChange = {
  status: CodeChangeStatus;
  path: string;
  patch: string;
  proposedPatch: string | null;
  beforeContent: string | null;
  afterContent: string | null;
  patchTruncated: boolean;
  linesAdded: number;
  linesRemoved: number;
  proposedAt: Date | null;
  resolvedAt: Date | null;
};

/** A projected capture event whose payload is a working-tree snapshot window's. */
export type ProjectedSnapshotEvent = {
  id: string;
  streamId: string;
  occurredAt: Date;
  payload: SnapshotWindowPayload;
  bodyRefs: CaptureBodyRefs;
};

/** A projected capture event whose payload is a transcript line's. */
export type ProjectedTranscriptEvent = {
  id: string;
  streamId: string;
  seq: string;
  payload: TranscriptCapturePayload;
  bodyRefs: CaptureBodyRefs;
  occurredAt: Date;
};

/** A projected capture event whose payload is an editor extension event's. */
export type ProjectedExtensionEvent = {
  id: string;
  occurredAt: Date;
  payload: ExtensionCapturePayload;
};

/** One snapshot window placed in its checkout's chain, timed by the hook that fired it. */
export type SnapshotWindow = {
  eventId: string;
  streamId: string;
  /** The `agent_hooks` stream of the session whose hook fired it. */
  hookStreamId: string;
  /** The paired hook event's time, else the upload's own. */
  at: Date;
  /** The opener's hook time, else the previous window's; null for the checkout's first window. */
  startedAt: Date | null;
  /** The one shell command the window brackets, from its Pre to its own Post. */
  bracketToolUseId: string | null;
  payload: SnapshotWindowPayload;
  bodyRefs: CaptureBodyRefs;
};

/** A stretch of time one agent span could have written to a checkout outside its edit tools. */
export type WriterInterval = {
  spanId: string;
  sessionId: string;
  turnId: string | null;
  /** The shell command it ran, read for the path it names; null for MCP calls and sub-agents. */
  command: string | null;
  startedAt: Date;
  /** Null while it may still be running. */
  endedAt: Date | null;
};

/** One uploaded recording segment's stretch of one stream. */
export type ProjectedRecordingSegment = {
  recordingId: string;
  stream: AssessmentRecordingStream;
  startedAt: Date;
  endedAt: Date;
};

/** The scope's recording takes, their uploaded segments, and the stamp once finalized. */
export type ProjectedRecording = {
  /** Sorted by start. */
  takes: RecordingPlaybackTake[];
  segments: ProjectedRecordingSegment[];
  /** Null until the upload window closes. */
  stampedGaps: RecordingGapView[] | null;
};

/** One repository commit with the flags that decide whether it counts. */
export type ProjectedRepositoryCommit = CountedCommitFlags & {
  sha: string;
  message: string;
  authoredAt: Date;
  committedAt: Date;
  additions: number;
  deletions: number;
  changedFileCount: number | null;
  afterDeadline: boolean;
};

/** Everything one projection of a scope reads: L0 events, their bodies and the external inputs. */
export type ProjectScopeInput = {
  scope: ProjectedCaptureScope;
  streams: ProjectedCaptureStream[];
  events: ProjectedCaptureEvent[];
  /** Every body the events reference, by sha256. */
  bodies: CaptureBodyContents;
  fileContents: CaptureFileContents;
  recording: ProjectedRecording;
  commits: ProjectedRepositoryCommit[];
};

/** One table's rows to insert and update, and the ids to delete. */
export type CaptureRowDiff<Row> = {
  inserts: Row[];
  updates: Row[];
  deleteIds: string[];
};

/** What one projection run changes in a scope's L1 rows. */
export type ScopeProjectionDiff = {
  sessions: CaptureRowDiff<AgentSessionRow>;
  turns: CaptureRowDiff<AgentTurnRow>;
  spans: CaptureRowDiff<AgentSpanRow>;
  codeChanges: CaptureRowDiff<CodeChangeRow>;
  commits: CaptureRowDiff<CaptureCommitRow>;
  mediaCoverage: CaptureRowDiff<MediaCoverageRow>;
  humanActions: CaptureRowDiff<HumanActionRow>;
};

/** The highest ingest ordinal of one stream a projection read, for its watermark. */
export type CaptureStreamWatermark = {
  streamId: string;
  maxIngestOrdinal: number;
};

/** One read of a scope for projection: the projector's input, the rows it replaces, and what to stamp. */
export type LoadedScopeProjection = {
  input: ProjectScopeInput;
  current: StoredCaptureRowSet;
  streamWatermarks: CaptureStreamWatermark[];
  recordingSegmentCount: number;
  commitCount: number;
};

/** One page of scopes a projector version bump left stale, and where the next page starts. */
export type StaleCaptureScopePage = {
  scopeIds: string[];
  /** The last scope id on a full page, or null once there is nothing after it. */
  nextCursor: string | null;
};

/** How many L1 rows one projection run inserted, updated and deleted. */
export type CaptureProjectionCounts = {
  inserted: number;
  updated: number;
  deleted: number;
};

/** What one rule feature computes: a number, a structured value, or null for an empty denominator. */
export type CaptureFeatureValue = number | CaptureAnnotationValue | null;

/** When a scope's work ran, from the clock's start to its end or, while open, its latest event. */
export type CaptureScopeSpan = {
  startedAt: Date;
  endedAt: Date;
};

// It reads only rows and the scope's span, so the same function runs over live
// L1 and, later, over a frozen session record.
/** One rule metric: the capability it needs to see anything, and how it reads a scope's rows. */
export type CaptureFeature = {
  name: CaptureMetricName;
  version: number;
  requires: CaptureCapability;
  compute: (
    rows: CaptureRowSet,
    scopeSpan: CaptureScopeSpan,
  ) => CaptureFeatureValue;
};

/** One rule metric only a scope that records can see, whatever its streams' capabilities. */
export type RecordingCaptureFeature = Omit<CaptureFeature, "requires">;
