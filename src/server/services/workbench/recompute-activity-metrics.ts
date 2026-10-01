import { and, asc, count, eq } from "drizzle-orm";
import { CodeEditOrigin } from "@/lib/enums/harness";
import { isCountedCandidateCommit } from "@/lib/helpers/assessments/commit-filters";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { computeActivityMetrics } from "@/lib/helpers/workbench/compute-activity-metrics";
import { toCodeEditStatus } from "@/lib/helpers/harness/to-code-edit-status";
import { toEventSourcePresence } from "@/lib/helpers/workbench/to-event-source-presence";
import type {
  RecomputeActivityMetricsResult,
  StoredSessionEvent,
} from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentSession,
  assessmentCodeEdit,
  assessmentCommit,
  assessmentRepository,
  assessmentSessionEvent,
  assessmentWorktree,
} from "@/server/db/schema";
import { upsertActivityMetrics } from "@/server/services/workbench/upsert-activity-metrics";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecomputeActivityMetricsInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A full recompute over every stored row, not an increment: the event table is
// cheaply indexed by (assessmentId, occurredAt), and recomputing is the only way
// a late or de-duplicated batch can never leave the row disagreeing with history.
/** Rebuild one assessment's activity metrics rollup from its raw telemetry, or no-op if it is gone. */
export async function recomputeActivityMetrics({
  assessmentId,
  database = db,
}: RecomputeActivityMetricsInput): Promise<RecomputeActivityMetricsResult | null> {
  const [assessmentRow] = await database
    .select({
      id: assessment.id,
      disclosureVersion: assessment.disclosureVersion,
    })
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
    codeEditStatusRows,
  ] = await Promise.all([
    database
      .select({
        kind: assessmentSessionEvent.kind,
        source: assessmentSessionEvent.source,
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

  const metrics = computeActivityMetrics({
    events,
    countedCommitShas: commitRows
      .filter(isCountedCandidateCommit)
      .map((commit) => commit.sha),
    sessionCount: agentSessionRows.length - subagentTypeBySessionId.size,
    subagentTypeBySessionId,
    worktreeCount: worktreeRows.length,
    ...toEventSourcePresence(eventRows),
    codeEditStatusCounts: codeEditStatusRows.map((row) => ({
      status: toCodeEditStatus(row.status),
      count: row.count,
    })),
    disclosureVersion: resolveDisclosureVersion(
      assessmentRow.disclosureVersion,
    ),
  });

  await upsertActivityMetrics({ assessmentId, metrics, database });

  return { eventCount: events.length, metrics };
}
