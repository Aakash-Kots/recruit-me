import { AssessmentRecordingStream } from "@/lib/enums/assessment-recordings";
import {
  AgentSpanKind,
  AgentSpanOutcome,
  AgentTurnOutcome,
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
  HumanActionKind,
} from "@/lib/enums/capture";
import { CaptureViewSourceKind } from "@/lib/enums/capture-query";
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
};

type SpanInput = TimedRowInput & {
  turnId: string | null;
  sessionId?: string;
  toolName?: string;
  targetPaths?: string[];
};

type CodeChangeInput = {
  id: string;
  proposedAt: number | null;
  resolvedAt: number | null;
  turnId?: string | null;
  path?: string;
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
    permissionMode: null,
    outcome,
    failureKind: null,
    startedAt: at(start),
    endedAt: end === undefined ? null : at(end),
    finalReplySha256,
    finalReplyTruncated: false,
    planSha256: null,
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

/** A tool call span. */
export function span({
  id,
  start,
  end,
  turnId,
  sessionId = SESSION_ID,
  toolName = "Read",
  targetPaths = [],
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
    outcome: AgentSpanOutcome.Succeeded,
    verificationCategory: null,
    startedAt: at(start),
    endedAt: end === undefined ? null : at(end),
    detail: {
      kind: AgentSpanKind.ToolCall,
      input: {},
      durationMs: null,
      hasPreHook: true,
      backgroundTaskId: null,
      outputTail: null,
    },
  };
}

/** An applied agent edit. */
export function codeChange({
  id,
  proposedAt,
  resolvedAt,
  turnId = null,
  path = "src/app.ts",
}: CodeChangeInput): CodeChangeRow {
  return {
    id,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    origin: CodeChangeOrigin.AgentTool,
    attributionBasis: CodeChangeAttributionBasis.EditHook,
    candidateSpanIds: null,
    status: CodeChangeStatus.Applied,
    path,
    turnId,
    spanId: null,
    sessionId: null,
    patchSha256: `patch-${id}`,
    proposedPatchSha256: null,
    beforeSha256: null,
    afterSha256: null,
    patchTruncated: false,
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
export function humanAction({ id, start, end }: TimedRowInput): HumanActionRow {
  return {
    id,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    kind: HumanActionKind.TerminalCommand,
    path: null,
    command: "bun test",
    exitCode: 0,
    verificationCategory: null,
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
