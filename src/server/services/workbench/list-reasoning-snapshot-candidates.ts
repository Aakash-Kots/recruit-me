import { and, eq, inArray, lt } from "drizzle-orm";
import { INSTRUMENTED_ASSESSMENT_ENVIRONMENTS } from "@/lib/constants/assessments";
import {
  WORKBENCH_REASONING_MIN_NEW_COMMITS,
  WORKBENCH_REASONING_PENDING_STALE_MS,
  WORKBENCH_TELEMETRY_LATE_GRACE_MS,
} from "@/lib/constants/workbench";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  ReasoningSnapshotStatus,
  ReasoningSnapshotTrigger,
} from "@/lib/enums/workbench";
import { isCountedCandidateCommit } from "@/lib/helpers/assessments/commit-filters";
import type {
  ListReasoningSnapshotCandidatesResult,
  ReasoningSnapshotCandidate,
} from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentCommit,
  assessmentReasoningSnapshot,
  assessmentRepository,
  assessmentSandbox,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListReasoningSnapshotCandidatesInput = {
  database?: DbOrTransaction;
};

type LatestCompletedSnapshot = {
  sequence: number;
  countedCommitCount: number;
  isFinal: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Statuses where the candidate can still push, so the graph is still growing. */
const IN_PROGRESS_STATUSES = [
  AssessmentStatus.Invited,
  AssessmentStatus.Accepted,
  AssessmentStatus.InProgress,
];

/** Statuses where work has stopped, so a final snapshot is the only run left. */
const TERMINAL_STATUSES = [
  AssessmentStatus.Submitted,
  AssessmentStatus.Completed,
  AssessmentStatus.Cancelled,
];

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One pass over every workbench assessment: sweep the stale pending rows, enqueue
// an in-progress assessment that has pushed enough new work, and enqueue a final
// run for a terminated one the freeze-time send never settled. Reads only counts,
// never rows, so the scheduler stays under Inngest's step-output ceiling.
/** Decide which assessments the cron should fan out a reasoning snapshot for. */
export async function listReasoningSnapshotCandidates({
  database = db,
}: ListReasoningSnapshotCandidatesInput = {}): Promise<ListReasoningSnapshotCandidatesResult> {
  const now = Date.now();

  // The orphan sweep first: a pending row older than the stale window is a run
  // that died, so any pending row that survives is young enough to still block.
  const orphaned = await database
    .update(assessmentReasoningSnapshot)
    .set({
      status: ReasoningSnapshotStatus.Failed,
      error: "orphaned",
      completedAt: new Date(),
    })
    .where(
      and(
        eq(assessmentReasoningSnapshot.status, ReasoningSnapshotStatus.Pending),
        lt(
          assessmentReasoningSnapshot.claimedAt,
          new Date(now - WORKBENCH_REASONING_PENDING_STALE_MS),
        ),
      ),
    )
    .returning({ id: assessmentReasoningSnapshot.id });

  const assessmentRows = await database
    .select({
      id: assessment.id,
      status: assessment.status,
      submittedAt: assessment.submittedAt,
      closedAt: assessment.closedAt,
    })
    .from(assessment)
    .where(
      and(
        inArray(
          assessment.environment,
          INSTRUMENTED_ASSESSMENT_ENVIRONMENTS,
        ),
        inArray(assessment.status, [
          ...IN_PROGRESS_STATUSES,
          ...TERMINAL_STATUSES,
        ]),
      ),
    );

  if (assessmentRows.length === 0) {
    return { candidates: [], orphanedCount: orphaned.length };
  }

  const assessmentIds = assessmentRows.map((row) => row.id);

  const [commitRows, snapshotRows, sandboxRows] = await Promise.all([
    database
      .select({
        assessmentId: assessmentRepository.assessmentId,
        isCandidateAuthored: assessmentCommit.isCandidateAuthored,
        isBaseline: assessmentCommit.isBaseline,
        isMergeCommit: assessmentCommit.isMergeCommit,
      })
      .from(assessmentCommit)
      .innerJoin(
        assessmentRepository,
        eq(assessmentRepository.id, assessmentCommit.assessmentRepositoryId),
      )
      .where(inArray(assessmentRepository.assessmentId, assessmentIds)),
    database
      .select({
        assessmentId: assessmentReasoningSnapshot.assessmentId,
        status: assessmentReasoningSnapshot.status,
        sequence: assessmentReasoningSnapshot.sequence,
        countedCommitCount: assessmentReasoningSnapshot.countedCommitCount,
        isFinal: assessmentReasoningSnapshot.isFinal,
      })
      .from(assessmentReasoningSnapshot)
      .where(inArray(assessmentReasoningSnapshot.assessmentId, assessmentIds)),
    database
      .select({
        assessmentId: assessmentSandbox.assessmentId,
        terminatedAt: assessmentSandbox.terminatedAt,
      })
      .from(assessmentSandbox)
      .where(inArray(assessmentSandbox.assessmentId, assessmentIds)),
  ]);

  const countedByAssessment = new Map<string, number>();
  for (const commit of commitRows) {
    if (!isCountedCandidateCommit(commit)) continue;
    countedByAssessment.set(
      commit.assessmentId,
      (countedByAssessment.get(commit.assessmentId) ?? 0) + 1,
    );
  }

  const hasPending = new Set<string>();
  const latestCompleted = new Map<string, LatestCompletedSnapshot>();
  for (const snapshot of snapshotRows) {
    if (snapshot.status === ReasoningSnapshotStatus.Pending) {
      hasPending.add(snapshot.assessmentId);
      continue;
    }
    if (snapshot.status !== ReasoningSnapshotStatus.Completed) continue;
    const current = latestCompleted.get(snapshot.assessmentId);
    if (current === undefined || snapshot.sequence > current.sequence) {
      latestCompleted.set(snapshot.assessmentId, {
        sequence: snapshot.sequence,
        countedCommitCount: snapshot.countedCommitCount,
        isFinal: snapshot.isFinal,
      });
    }
  }

  const terminatedAtByAssessment = new Map<string, Date>();
  for (const sandbox of sandboxRows) {
    if (sandbox.terminatedAt === null) continue;
    const current = terminatedAtByAssessment.get(sandbox.assessmentId);
    if (current === undefined || sandbox.terminatedAt > current) {
      terminatedAtByAssessment.set(sandbox.assessmentId, sandbox.terminatedAt);
    }
  }

  // The freeze-time send is the primary path to a final snapshot; this backstop
  // only fires once the grace and stale windows have both passed, so it never
  // races that send or a run it is still retrying.
  const finalThreshold =
    now - (WORKBENCH_TELEMETRY_LATE_GRACE_MS + WORKBENCH_REASONING_PENDING_STALE_MS);

  const candidates: ReasoningSnapshotCandidate[] = [];
  for (const row of assessmentRows) {
    if (hasPending.has(row.id)) continue;

    const countedCommitCount = countedByAssessment.get(row.id) ?? 0;
    const completed = latestCompleted.get(row.id);

    if (IN_PROGRESS_STATUSES.some((status) => status === row.status)) {
      const lastCount = completed?.countedCommitCount ?? 0;
      if (
        countedCommitCount - lastCount >=
        WORKBENCH_REASONING_MIN_NEW_COMMITS
      ) {
        candidates.push({
          assessmentId: row.id,
          trigger: ReasoningSnapshotTrigger.Scheduled,
          dedupKey: String(countedCommitCount),
        });
      }
      continue;
    }

    if (completed?.isFinal === true) continue;

    const terminatedAt =
      terminatedAtByAssessment.get(row.id) ?? row.submittedAt ?? row.closedAt;
    if (terminatedAt === null || terminatedAt.getTime() > finalThreshold) {
      continue;
    }
    if (completed === undefined && countedCommitCount === 0) continue;

    candidates.push({
      assessmentId: row.id,
      trigger: ReasoningSnapshotTrigger.Final,
      dedupKey: "final",
    });
  }

  return { candidates, orphanedCount: orphaned.length };
}
