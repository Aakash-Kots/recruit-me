import { AssessmentRecordingStream } from "@/lib/enums/assessment-recordings";
import {
  AgentSpanKind,
  AgentSpanOutcome,
  AgentTurnOutcome,
  CaptureAnnotationKind,
  CaptureAnnotationProducer,
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
  HumanActionKind,
  PromptIntent,
  PromptScope,
  RecordingObservationItem,
  VerificationCategory,
} from "@/lib/enums/capture";
import { CaptureViewSourceKind } from "@/lib/enums/capture-query";
import { ClaudePermissionMode } from "@/lib/enums/harness";
import {
  ObservationVisibility,
  ObservedActivity,
  ObservedApp,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { freezeSessionRecord } from "@/lib/helpers/session-record/freeze-session-record";
import { toSessionRecord } from "@/lib/helpers/session-record/to-session-record";
import type {
  AgentSessionRow,
  AgentSpanRow,
  AgentTurnRow,
  CaptureCommitRow,
  CaptureRowSet,
  CaptureAnnotationRow,
  CodeChangeRow,
  HumanActionRow,
  MediaCoverageRow,
  RecordingObservationStepValue,
  RecordingObservationValue,
  RecordingObservationWindowValue,
  StoredCaptureRow,
} from "@/lib/types/capture";
import type {
  CaptureView,
  CaptureViewAnnotationRun,
} from "@/lib/types/capture-query";
import { TEST_SCOPE_ID } from "../capture-projector/_capture-fixtures";
import { toSessionRecordInputs } from "../session-record/_session-record-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TimedRowInput = {
  id: string;
  /** Seconds after the fixture epoch the row starts. */
  start: number;
  /** Seconds after the fixture epoch the row ends; omitted for a row still open. */
  end?: number;
};

type SessionInput = {
  id: string;
  parentSpanId?: string;
};

type TurnInput = TimedRowInput & {
  sessionId?: string;
  outcome?: AgentTurnOutcome;
  finalReplySha256?: string | null;
  planSha256?: string | null;
  permissionMode?: ClaudePermissionMode | null;
};

type SpanInput = TimedRowInput & {
  turnId: string | null;
  sessionId?: string;
  toolName?: string;
  targetPaths?: string[];
  outcome?: AgentSpanOutcome;
  verificationCategory?: VerificationCategory | null;
  outputTail?: string | null;
  command?: string;
};

type CodeChangeInput = {
  id: string;
  proposedAt: number | null;
  resolvedAt: number | null;
  turnId?: string | null;
  path?: string;
  origin?: CodeChangeOrigin;
  status?: CodeChangeStatus;
  patchTruncated?: boolean;
};

type HumanActionInput = TimedRowInput & {
  command?: string;
  exitCode?: number | null;
  verificationCategory?: VerificationCategory | null;
};

type IntentLabelInput = {
  turnId: string;
  intent?: PromptIntent;
};

type ObservationInput = {
  id: string;
  start: number;
  end: number;
  value: RecordingObservationValue;
  subjectKey?: string | null;
  quote?: string | null;
};

type CommitInput = {
  sha: string;
  at: number;
  message?: string;
};

type CaptureViewLabels = {
  annotations?: StoredCaptureRow<CaptureAnnotationRow>[];
  annotationRuns?: readonly CaptureViewAnnotationRun[];
};

type CoverageInput = TimedRowInput & {
  end: number;
  recordingId?: string;
  stream?: AssessmentRecordingStream;
  covered?: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EPOCH_MS = Date.parse("2026-10-05T14:00:00.000Z");

/** The agent session fixture turns and spans default to. */
export const SESSION_ID = "session-main";

/** A completed `prompt_intent` run, for a view that has intent labels. */
export const INTENT_RUN: CaptureViewAnnotationRun = {
  id: "run-intent",
  kind: CaptureAnnotationKind.PromptIntent,
};

/** A completed `recording_observation` run, for a view that has been watched. */
export const OBSERVATION_RUN: CaptureViewAnnotationRun = {
  id: "run-observation",
  kind: CaptureAnnotationKind.RecordingObservation,
};

const EMPTY_ROWS: CaptureRowSet = {
  sessions: [],
  turns: [],
  spans: [],
  codeChanges: [],
  commits: [],
  mediaCoverage: [],
  humanActions: [],
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** The instant a number of seconds after the fixture epoch. */
export function at(seconds: number): Date {
  return new Date(EPOCH_MS + seconds * 1_000);
}

/** An agent session; one with a parent span is a sub-agent. */
export function session({ id, parentSpanId }: SessionInput): AgentSessionRow {
  return {
    id,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    provider: AgentProviderKind.ClaudeCode,
    providerSessionId: id,
    parentSessionId: null,
    parentSpanId: parentSpanId ?? null,
    subagentType: null,
    startSource: null,
    model: null,
    inputTokens: null,
    outputTokens: null,
    cacheReadTokens: null,
    cacheCreationTokens: null,
    startedAt: at(0),
    endedAt: null,
  };
}

/** A prompt whose texts are stored under `prompt-<id>` and, by default, `reply-<id>`. */
export function turn({
  id,
  start,
  end,
  sessionId = SESSION_ID,
  outcome = AgentTurnOutcome.Completed,
  finalReplySha256 = `reply-${id}`,
  planSha256 = null,
  permissionMode = null,
}: TurnInput): AgentTurnRow {
  return {
    id,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    sessionId,
    ordinal: 1,
    promptSha256: `prompt-${id}`,
    promptChars: 0,
    promptTruncated: false,
    expandedCommand: null,
    permissionMode,
    outcome,
    failureKind: null,
    startedAt: at(start),
    endedAt: end === undefined ? null : at(end),
    finalReplySha256,
    finalReplyTruncated: false,
    planSha256,
    planTruncated: false,
    model: null,
    inputTokens: null,
    outputTokens: null,
    cacheReadTokens: null,
    cacheCreationTokens: null,
    thinkingBlockCount: null,
    thinkingChars: null,
  };
}

/** A tool call span; a `command` is a shell call's input. */
export function span({
  id,
  start,
  end,
  turnId,
  sessionId = SESSION_ID,
  toolName = "Read",
  targetPaths = [],
  outcome = AgentSpanOutcome.Succeeded,
  verificationCategory = null,
  outputTail = null,
  command,
}: SpanInput): AgentSpanRow {
  return {
    id,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    turnId,
    sessionId,
    parentSpanId: null,
    kind: AgentSpanKind.ToolCall,
    toolName,
    toolUseId: id,
    targetPaths,
    outcome,
    verificationCategory,
    startedAt: at(start),
    endedAt: end === undefined ? null : at(end),
    detail: {
      kind: AgentSpanKind.ToolCall,
      input: command === undefined ? {} : { command },
      durationMs: null,
      hasPreHook: true,
      backgroundTaskId: null,
      outputTail,
    },
  };
}

/** A file change, by default an applied agent edit. */
export function codeChange({
  id,
  proposedAt,
  resolvedAt,
  turnId = null,
  path = "src/app.ts",
  origin = CodeChangeOrigin.AgentTool,
  status = CodeChangeStatus.Applied,
  patchTruncated = false,
}: CodeChangeInput): CodeChangeRow {
  return {
    id,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    origin,
    attributionBasis: CodeChangeAttributionBasis.EditHook,
    candidateSpanIds: null,
    status,
    path,
    turnId,
    spanId: null,
    sessionId: null,
    patchSha256: `patch-${id}`,
    proposedPatchSha256: null,
    beforeSha256: null,
    afterSha256: null,
    patchTruncated,
    linesAdded: 3,
    linesRemoved: 1,
    keptLines: null,
    rewrittenLines: null,
    revertedLines: null,
    proposedAt: proposedAt === null ? null : at(proposedAt),
    resolvedAt: resolvedAt === null ? null : at(resolvedAt),
  };
}

/** A terminal command the candidate ran. */
export function humanAction({
  id,
  start,
  end,
  command = "bun test",
  exitCode = 0,
  verificationCategory = null,
}: HumanActionInput): HumanActionRow {
  return {
    id,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    kind: HumanActionKind.TerminalCommand,
    path: null,
    command,
    exitCode,
    verificationCategory,
    startedAt: at(start),
    endedAt: end === undefined ? null : at(end),
    durationMs: null,
  };
}

/** A counted commit. */
export function commit({
  sha,
  at: seconds,
  message = "fix the parser",
}: CommitInput): CaptureCommitRow {
  return {
    id: `commit-${sha}`,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    sha,
    message,
    authoredAt: at(seconds),
    committedAt: at(seconds),
    linesAdded: 1,
    linesRemoved: 0,
    filesChanged: 1,
    afterDeadline: false,
  };
}

/** A covered stretch, or a gap, of one recording stream. */
export function coverage({
  id,
  start,
  end,
  recordingId = "recording-1",
  stream = AssessmentRecordingStream.Screen,
  covered = true,
}: CoverageInput): MediaCoverageRow {
  return {
    id,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    recordingId,
    stream,
    covered,
    gapReason: null,
    startedAt: at(start),
    endedAt: at(end),
  };
}

/** A `prompt_intent` label on one turn, from the fixture intent run. */
export function intentLabel({
  turnId,
  intent = PromptIntent.Implement,
}: IntentLabelInput): StoredCaptureRow<CaptureAnnotationRow> {
  return {
    id: `intent-${turnId}`,
    scopeId: TEST_SCOPE_ID,
    sessionRecordId: "record-1",
    runId: INTENT_RUN.id,
    subjectKey: `E:${turnId}`,
    kind: CaptureAnnotationKind.PromptIntent,
    producer: CaptureAnnotationProducer.Model,
    version: 1,
    metricName: null,
    valueNumeric: null,
    value: { intent, scope: PromptScope.OnePart },
    quote: null,
    rangeStart: null,
    rangeEnd: null,
    itemKey: null,
  };
}

/** One `recording_observation` row, from the fixture observation run. */
export function observation({
  id,
  start,
  end,
  value,
  subjectKey = null,
  quote = null,
}: ObservationInput): StoredCaptureRow<CaptureAnnotationRow> {
  return {
    id,
    scopeId: TEST_SCOPE_ID,
    sessionRecordId: "record-1",
    runId: OBSERVATION_RUN.id,
    subjectKey,
    kind: CaptureAnnotationKind.RecordingObservation,
    producer: CaptureAnnotationProducer.Model,
    version: 1,
    metricName: null,
    valueNumeric: null,
    value,
    quote,
    rangeStart: at(start),
    rangeEnd: at(end),
    itemKey: null,
  };
}

/** A watched recording window's value, with the visibility its outcome implies. */
export function windowValue(
  outcome: RecordingObservationWindowOutcome,
): RecordingObservationWindowValue {
  return {
    item: RecordingObservationItem.Window,
    outcome,
    visibility:
      outcome === RecordingObservationWindowOutcome.Failed
        ? null
        : outcome === RecordingObservationWindowOutcome.Unreadable
          ? ObservationVisibility.Unreadable
          : ObservationVisibility.Clear,
    segmentCount: 1,
  };
}

/** An on-screen step's value: the candidate exploring code in the editor. */
export function stepValue(description: string): RecordingObservationStepValue {
  return {
    item: RecordingObservationItem.Step,
    app: ObservedApp.Editor,
    activity: ObservedActivity.ExploringCode,
    description,
  };
}

/** A fixed observation id: annotation ids are UUIDs, which `O:` keys require. */
export function observationId(ordinal: number): string {
  return `00000000-0000-4000-8000-${String(ordinal).padStart(12, "0")}`;
}

/** The scenario record's view with its L1 rows, and optionally its labels, swapped for hand-built ones. */
export async function toCaptureView(
  rows: Partial<CaptureRowSet>,
  { annotations = [], annotationRuns = [] }: CaptureViewLabels = {},
): Promise<CaptureView> {
  const record = toSessionRecord(
    await freezeSessionRecord(await toSessionRecordInputs()),
  );
  return {
    scopeId: TEST_SCOPE_ID,
    meta: record.meta,
    sources: record.sources.streams,
    rows: { ...EMPTY_ROWS, ...rows },
    annotations,
    annotationRuns,
    origin: {
      kind: CaptureViewSourceKind.Record,
      sessionRecordId: "record-1",
    },
  };
}
