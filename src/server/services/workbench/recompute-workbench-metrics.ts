import { and, asc, count, eq } from "drizzle-orm";
import { CodeEditOrigin } from "@/lib/enums/harness";
import {
  AssessmentSessionEventKind,
  PromptScoreStatus,
} from "@/lib/enums/workbench";
import { isCountedCandidateCommit } from "@/lib/helpers/assessments/commit-filters";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { computeWorkbenchMetrics } from "@/lib/helpers/workbench/compute-workbench-metrics";
import { toCodeEditStatus } from "@/lib/helpers/harness/to-code-edit-status";
import { toSessionEventSource } from "@/lib/helpers/workbench/to-session-event-source";
import type {
  RecomputeWorkbenchMetricsResult,
  StoredSessionEvent,
} from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentSession,
  assessmentCodeEdit,
  assessmentCommit,
  assessmentPrompt,
  assessmentRepository,
  assessmentSessionEvent,
  assessmentWorktree,
} from "@/server/db/schema";
import { countAssessmentEventsBySource } from "@/server/services/workbench/count-assessment-events-by-source";
import { upsertWorkbenchMetrics } from "@/server/services/workbench/upsert-workbench-metrics";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecomputeWorkbenchMetricsInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A full recompute over every stored row, not an increment: the event table is
// cheaply indexed by (assessmentId, occurredAt), and recomputing is the only way
// a late or de-duplicated batch can never leave the row disagreeing with history.
/** Rebuild one assessment's workbench rollup from its raw telemetry, or no-op if it is gone. */
export async function recomputeWorkbenchMetrics({
  assessmentId,
  database = db,
}: RecomputeWorkbenchMetricsInput): Promise<RecomputeWorkbenchMetricsResult | null> {
  const [assessmentRow] = await database
    .select({ id: assessment.id, disclosureVersion: assessment.disclosureVersion })
    .from(assessment)
    .where(eq(assessment.id, assessmentId))
    .limit(1);

  // The rollup trigger races the freeze cascade that deletes the assessment.
  if (!assessmentRow) return null;

  const [
    eventRows,
    agentSessionRows,
    worktreeRows,
    commitRows,
    promptRows,
    sourceCounts,
    heartbeatSourceRows,
    codeEditStatusRows,
  ] = await Promise.all([
      database
        .select({
          kind: assessmentSessionEvent.kind,
          worktreeId: assessmentSessionEvent.worktreeId,
          agentSessionId: assessmentSessionEvent.agentSessionId,
          payload: assessmentSessionEvent.payload,
          occurredAt: assessmentSessionEvent.occurredAt,
          receivedAt: assessmentSessionEvent.receivedAt,
        })
        .from(assessmentSessionEvent)
        .where(eq(assessmentSessionEvent.assessmentId, assessmentId))
        .orderBy(asc(assessmentSessionEvent.occurredAt)),
      database
        .select({
          id: assessmentAgentSession.id,
          parentAgentSessionId: assessmentAgentSession.parentAgentSessionId,
          agentType: assessmentAgentSession.agentType,
        })
        .from(assessmentAgentSession)
        .where(eq(assessmentAgentSession.assessmentId, assessmentId)),
      // Deleted worktrees included: the count is how many the candidate ever
      // opened, not how many survive.
      database
        .select({ id: assessmentWorktree.id })
        .from(assessmentWorktree)
        .where(eq(assessmentWorktree.assessmentId, assessmentId)),
      database
        .select({
          sha: assessmentCommit.sha,
          isCandidateAuthored: assessmentCommit.isCandidateAuthored,
          isBaseline: assessmentCommit.isBaseline,
          isMergeCommit: assessmentCommit.isMergeCommit,
        })
        .from(assessmentCommit)
        .innerJoin(
          assessmentRepository,
          eq(assessmentRepository.id, assessmentCommit.assessmentRepositoryId),
        )
        .where(eq(assessmentRepository.assessmentId, assessmentId)),
      // Scored rows only: a pending or failed prompt has no score to average.
      database
        .select({ qualityScore: assessmentPrompt.qualityScore })
        .from(assessmentPrompt)
        .where(
          and(
            eq(assessmentPrompt.assessmentId, assessmentId),
            eq(assessmentPrompt.scoreStatus, PromptScoreStatus.Scored),
          ),
        ),
      countAssessmentEventsBySource({ assessmentId, database }),
      // Which sources emitted presence, so the presence and diff-review group
      // counts as observed only when a heartbeat-bearing source actually reported.
      database
        .selectDistinct({ source: assessmentSessionEvent.source })
        .from(assessmentSessionEvent)
        .where(
          and(
            eq(assessmentSessionEvent.assessmentId, assessmentId),
            eq(
              assessmentSessionEvent.kind,
              AssessmentSessionEventKind.WorkbenchHeartbeat,
            ),
          ),
        ),
      // Sub-agent sessions' edits included: the candidate reviewed those too.
      // Snapshot rows are excluded: nobody reviewed a shell or hand edit.
      database
        .select({ status: assessmentCodeEdit.status, count: count() })
        .from(assessmentCodeEdit)
        .where(
          and(
            eq(assessmentCodeEdit.assessmentId, assessmentId),
            eq(assessmentCodeEdit.origin, CodeEditOrigin.AgentTool),
          ),
        )
        .groupBy(assessmentCodeEdit.status),
    ]);

  // The one cast: the column types cannot narrow into the per-kind payload union,
  // but ingest validated every row against that same union on the way in.
  const events = eventRows as unknown as StoredSessionEvent[];
  const subagentTypeBySessionId = new Map(
    agentSessionRows
      .filter((session) => session.parentAgentSessionId !== null)
      .map((session) => [session.id, session.agentType]),
  );

  const metrics = computeWorkbenchMetrics({
    events,
    prompts: promptRows,
    countedCommitShas: commitRows
      .filter(isCountedCandidateCommit)
      .map((commit) => commit.sha),
    sessionCount: agentSessionRows.length - subagentTypeBySessionId.size,
    subagentTypeBySessionId,
    worktreeCount: worktreeRows.length,
    presentSources: sourceCounts.map((sourceCount) => sourceCount.source),
    heartbeatSources: heartbeatSourceRows.flatMap((row) => {
      const source = toSessionEventSource(row.source);
      return source === null ? [] : [source];
    }),
    codeEditStatusCounts: codeEditStatusRows.map((row) => ({
      status: toCodeEditStatus(row.status),
      count: row.count,
    })),
    disclosureVersion: resolveDisclosureVersion(assessmentRow.disclosureVersion),
  });

  await upsertWorkbenchMetrics({ assessmentId, metrics, database });

  return { eventCount: events.length, metrics };
}
