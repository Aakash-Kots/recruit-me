import { and, asc, between, eq, gte, inArray, isNull, lt, type Column, type SQL } from "drizzle-orm";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import type {
  EvalRunLevelRecord,
  RecordedReasoningSliceMessage,
} from "@/lib/types/assessment-evals";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentMessage,
  assessmentEvalRun,
  assessmentSessionEvent,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadLatestEvalRunsByAssessmentIdInput = {
  assessmentIds: readonly string[];
  database: DbOrTransaction;
};

// Which of an agent session's rows to read: a null bound reads without it.
type AiCollaborationRowFilter = {
  /** Inclusive. */
  occurredFrom: Date | null;
  /** Exclusive. */
  occurredBefore: Date | null;
  /** Exclusive: a row recorded later arrived after the session's windows were listed. */
  recordedBefore: Date | null;
};

type ToAiCollaborationRowConditionsInput = {
  filter: AiCollaborationRowFilter;
  occurredAtColumn: Column;
  recordedAtColumn: Column;
};

type ReadAiCollaborationMessagesInput = AiCollaborationRowFilter & {
  agentSessionId: string;
  database: DbOrTransaction;
};

type ReadAiCollaborationSessionEventsInput = AiCollaborationRowFilter & {
  assessmentId: string;
  agentSessionId: string;
  database: DbOrTransaction;
};

type ReadAiCollaborationWorktreeEventsInput = AiCollaborationRowFilter & {
  assessmentId: string;
  worktreeId: string;
  /** Inclusive: the first and last of the session's own rows. */
  spanStart: Date;
  spanEnd: Date;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SESSION_EVENT_COLUMNS = {
  id: assessmentSessionEvent.id,
  kind: assessmentSessionEvent.kind,
  worktreeId: assessmentSessionEvent.worktreeId,
  agentSessionId: assessmentSessionEvent.agentSessionId,
  payload: assessmentSessionEvent.payload,
  occurredAt: assessmentSessionEvent.occurredAt,
  receivedAt: assessmentSessionEvent.receivedAt,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Joined on the collected head, so a run left over from an earlier head never
// stands in for the submission. An assessment with no runs has no entry.
/** Each assessment's runs on its submitted head, keyed by assessment id. */
export async function readLatestEvalRunsByAssessmentId({
  assessmentIds,
  database,
}: ReadLatestEvalRunsByAssessmentIdInput): Promise<
  Map<string, EvalRunLevelRecord[]>
> {
  if (assessmentIds.length === 0) return new Map();

  const rows = await database
    .select({
      assessmentId: assessmentEvalRun.assessmentId,
      eval: assessmentEvalRun.eval,
      status: assessmentEvalRun.status,
      level: assessmentEvalRun.level,
      promptVersion: assessmentEvalRun.promptVersion,
    })
    .from(assessmentEvalRun)
    .innerJoin(
      assessment,
      and(
        eq(assessment.id, assessmentEvalRun.assessmentId),
        eq(assessment.submissionHeadSha, assessmentEvalRun.headSha),
      ),
    )
    .where(inArray(assessmentEvalRun.assessmentId, [...assessmentIds]));

  const rowsByAssessmentId = Map.groupBy(rows, (row) => row.assessmentId);
  return new Map(
    [...rowsByAssessmentId].map(([assessmentId, runRows]) => [
      assessmentId,
      runRows.map(
        (row): EvalRunLevelRecord => ({
          eval: toAssessmentEval(row.eval),
          status: toAssessmentEvalRunStatus(row.status),
          level: row.level,
          promptVersion: row.promptVersion,
        }),
      ),
    ]),
  );
}

/** The where-conditions a row filter sets, skipping its null bounds. */
function toAiCollaborationRowConditions({
  filter,
  occurredAtColumn,
  recordedAtColumn,
}: ToAiCollaborationRowConditionsInput): SQL[] {
  return [
    filter.occurredFrom === null ? null : gte(occurredAtColumn, filter.occurredFrom),
    filter.occurredBefore === null ? null : lt(occurredAtColumn, filter.occurredBefore),
    filter.recordedBefore === null ? null : lt(recordedAtColumn, filter.recordedBefore),
  ].filter((condition) => condition !== null);
}

/** An agent session's transcript rows within a filter, by ordinal. */
export async function readAiCollaborationMessages({
  agentSessionId,
  database,
  ...filter
}: ReadAiCollaborationMessagesInput): Promise<RecordedReasoningSliceMessage[]> {
  return database
    .select({
      agentSessionId: assessmentAgentMessage.agentSessionId,
      ordinal: assessmentAgentMessage.ordinal,
      occurredAt: assessmentAgentMessage.occurredAt,
      createdAt: assessmentAgentMessage.createdAt,
      entry: assessmentAgentMessage.payload,
    })
    .from(assessmentAgentMessage)
    .where(
      and(
        eq(assessmentAgentMessage.agentSessionId, agentSessionId),
        ...toAiCollaborationRowConditions({
          filter,
          occurredAtColumn: assessmentAgentMessage.occurredAt,
          recordedAtColumn: assessmentAgentMessage.createdAt,
        }),
      ),
    )
    .orderBy(asc(assessmentAgentMessage.ordinal));
}

// The one cast in each event read, as the reasoning slice makes it: ingest validated
// every payload against the per-kind union the column type cannot narrow into.
/** The session events an agent session recorded within a filter. */
export async function readAiCollaborationSessionEvents({
  assessmentId,
  agentSessionId,
  database,
  ...filter
}: ReadAiCollaborationSessionEventsInput): Promise<ReasoningSliceEvent[]> {
  const rows = await database
    .select(SESSION_EVENT_COLUMNS)
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        eq(assessmentSessionEvent.agentSessionId, agentSessionId),
        ...toAiCollaborationRowConditions({
          filter,
          occurredAtColumn: assessmentSessionEvent.occurredAt,
          recordedAtColumn: assessmentSessionEvent.receivedAt,
        }),
      ),
    )
    .orderBy(asc(assessmentSessionEvent.occurredAt));
  return rows as unknown as ReasoningSliceEvent[];
}

// Diff views, terminal commands and saves carry no session id, so the ones in the
// session's worktree while it ran are read alongside it.
/** The worktree's session-less events within an agent session's span and a filter. */
export async function readAiCollaborationWorktreeEvents({
  assessmentId,
  worktreeId,
  spanStart,
  spanEnd,
  database,
  ...filter
}: ReadAiCollaborationWorktreeEventsInput): Promise<ReasoningSliceEvent[]> {
  const rows = await database
    .select(SESSION_EVENT_COLUMNS)
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        eq(assessmentSessionEvent.worktreeId, worktreeId),
        isNull(assessmentSessionEvent.agentSessionId),
        between(assessmentSessionEvent.occurredAt, spanStart, spanEnd),
        ...toAiCollaborationRowConditions({
          filter,
          occurredAtColumn: assessmentSessionEvent.occurredAt,
          recordedAtColumn: assessmentSessionEvent.receivedAt,
        }),
      ),
    )
    .orderBy(asc(assessmentSessionEvent.occurredAt));
  return rows as unknown as ReasoningSliceEvent[];
}
