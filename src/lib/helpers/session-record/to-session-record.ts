import {
  AssessmentRecordingEndReason,
  AssessmentRecordingStatus,
  AssessmentRecordingStream,
  RecordingGapReason,
} from "@/lib/enums/assessment-recordings";
import {
  AssessmentEvalMilestone,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import {
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
} from "@/lib/enums/assessments";
import {
  AgentSpanKind,
  AgentSpanOutcome,
  AgentTurnOutcome,
  CaptureCapability,
  CaptureSource,
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
  HumanActionKind,
  VerificationCategory,
} from "@/lib/enums/capture";
import {
  ClaudePermissionMode,
  ClaudeSessionStartSource,
  ClaudeStopFailureKind,
} from "@/lib/enums/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { SessionRecordUnreadableError } from "@/lib/errors/session-record";
import { agentSpanDetailSchema } from "@/lib/schemas";
import type {
  AgentSpanRow,
  AgentSessionRow,
  AgentTurnRow,
  CaptureCommitRow,
  CodeChangeRow,
  HumanActionRow,
  MediaCoverageRow,
} from "@/lib/types/capture";
import type {
  SessionRecord,
  SessionRecordMeta,
  SessionRecordRecording,
  SessionRecordSources,
  StoredJson,
  StoredSessionRecord,
} from "@/lib/types/session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnumObject<Value extends string> = Record<string, Value>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A lookup, never a cast, so a value the enum lost fails here instead of
// flowing on as a lie.
function toEnumValue<Value extends string>(
  values: EnumObject<Value>,
  stored: string,
): Value {
  const value = Object.values(values).find((candidate) => candidate === stored);
  if (value === undefined) {
    throw new SessionRecordUnreadableError(
      `A stored session record holds the unknown value "${stored}"`,
    );
  }
  return value;
}

function toSession(row: StoredJson<AgentSessionRow>): AgentSessionRow {
  return {
    ...row,
    provider: toEnumValue(AgentProviderKind, row.provider),
    startSource:
      row.startSource === null
        ? null
        : toEnumValue(ClaudeSessionStartSource, row.startSource),
    startedAt: new Date(row.startedAt),
    endedAt: row.endedAt === null ? null : new Date(row.endedAt),
  };
}

function toTurn(row: StoredJson<AgentTurnRow>): AgentTurnRow {
  return {
    ...row,
    permissionMode:
      row.permissionMode === null
        ? null
        : toEnumValue(ClaudePermissionMode, row.permissionMode),
    outcome: toEnumValue(AgentTurnOutcome, row.outcome),
    failureKind:
      row.failureKind === null
        ? null
        : toEnumValue(ClaudeStopFailureKind, row.failureKind),
    startedAt: new Date(row.startedAt),
    endedAt: row.endedAt === null ? null : new Date(row.endedAt),
  };
}

function toSpan(row: StoredJson<AgentSpanRow>): AgentSpanRow {
  const detail = agentSpanDetailSchema.safeParse(row.detail);
  if (!detail.success) {
    throw new SessionRecordUnreadableError(
      `A stored session record holds an unreadable detail on span ${row.id}`,
    );
  }
  return {
    ...row,
    kind: toEnumValue(AgentSpanKind, row.kind),
    outcome:
      row.outcome === null ? null : toEnumValue(AgentSpanOutcome, row.outcome),
    verificationCategory:
      row.verificationCategory === null
        ? null
        : toEnumValue(VerificationCategory, row.verificationCategory),
    startedAt: new Date(row.startedAt),
    endedAt: row.endedAt === null ? null : new Date(row.endedAt),
    detail: detail.data,
  };
}

function toCodeChange(row: StoredJson<CodeChangeRow>): CodeChangeRow {
  return {
    ...row,
    origin: toEnumValue(CodeChangeOrigin, row.origin),
    attributionBasis: toEnumValue(
      CodeChangeAttributionBasis,
      row.attributionBasis,
    ),
    status: toEnumValue(CodeChangeStatus, row.status),
    proposedAt: row.proposedAt === null ? null : new Date(row.proposedAt),
    resolvedAt: row.resolvedAt === null ? null : new Date(row.resolvedAt),
  };
}

function toCommit(row: StoredJson<CaptureCommitRow>): CaptureCommitRow {
  return {
    ...row,
    authoredAt: new Date(row.authoredAt),
    committedAt: new Date(row.committedAt),
  };
}

function toMediaCoverage(row: StoredJson<MediaCoverageRow>): MediaCoverageRow {
  return {
    ...row,
    stream: toEnumValue(AssessmentRecordingStream, row.stream),
    gapReason:
      row.gapReason === null
        ? null
        : toEnumValue(RecordingGapReason, row.gapReason),
    startedAt: new Date(row.startedAt),
    endedAt: new Date(row.endedAt),
  };
}

function toHumanAction(row: StoredJson<HumanActionRow>): HumanActionRow {
  return {
    ...row,
    kind: toEnumValue(HumanActionKind, row.kind),
    verificationCategory:
      row.verificationCategory === null
        ? null
        : toEnumValue(VerificationCategory, row.verificationCategory),
    startedAt: new Date(row.startedAt),
    endedAt: row.endedAt === null ? null : new Date(row.endedAt),
  };
}

function toMeta(meta: StoredJson<SessionRecordMeta>): SessionRecordMeta {
  return {
    ...meta,
    kind: toEnumValue(AssessmentKind, meta.kind),
    environment:
      meta.environment === null
        ? null
        : toEnumValue(AssessmentEnvironment, meta.environment),
    format: toEnumValue(AssessmentFormat, meta.format),
    startedAt: new Date(meta.startedAt),
    endedAt: new Date(meta.endedAt),
    dueAt: meta.dueAt === null ? null : new Date(meta.dueAt),
    submittedAt: meta.submittedAt === null ? null : new Date(meta.submittedAt),
    cutoffAt: new Date(meta.cutoffAt),
    milestones: meta.milestones.map(({ milestone, at }) => ({
      milestone: toEnumValue(AssessmentEvalMilestone, milestone),
      at: new Date(at),
    })),
  };
}

function toSources(
  sources: StoredJson<SessionRecordSources>,
): SessionRecordSources {
  return {
    ...sources,
    streams: sources.streams.map((stream) => ({
      ...stream,
      source: toEnumValue(CaptureSource, stream.source),
      provider:
        stream.provider === null
          ? null
          : toEnumValue(AgentProviderKind, stream.provider),
      capabilities: stream.capabilities.map((capability) =>
        toEnumValue(CaptureCapability, capability),
      ),
    })),
  };
}

function toRecording(
  recording: StoredJson<SessionRecordRecording>,
): SessionRecordRecording {
  const { settleReason } = recording.stamp;
  return {
    required: recording.required,
    stamp: {
      isStamped: recording.stamp.isStamped,
      settleReason:
        settleReason === null
          ? null
          : toEnumValue(AssessmentEvalSettleReason, settleReason),
    },
    takes: recording.takes.map((take) => ({
      ...take,
      status: toEnumValue(AssessmentRecordingStatus, take.status),
      endReason:
        take.endReason === null
          ? null
          : toEnumValue(AssessmentRecordingEndReason, take.endReason),
      startedAt: new Date(take.startedAt),
      endedAt: take.endedAt === null ? null : new Date(take.endedAt),
    })),
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Revive a stored session record's dates and enums, so rule features read it as live L1. */
export function toSessionRecord(stored: StoredSessionRecord): SessionRecord {
  return {
    meta: toMeta(stored.meta),
    sources: toSources(stored.sources),
    recording: toRecording(stored.recording),
    sessions: stored.sessions.map(toSession),
    turns: stored.turns.map(toTurn),
    spans: stored.spans.map(toSpan),
    codeChanges: stored.codeChanges.map(toCodeChange),
    commits: stored.commits.map(toCommit),
    mediaCoverage: stored.mediaCoverage.map(toMediaCoverage),
    humanActions: stored.humanActions.map(toHumanAction),
  };
}
