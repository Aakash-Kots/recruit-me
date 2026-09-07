import { and, eq, max } from "drizzle-orm";
import { ASSESSMENT_COMMIT_SYNC_OVERLAP_DAYS } from "@/lib/constants/assessments";
import type { AssessmentCommitWatermark } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentCommit } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadAssessmentCommitWatermarkInput = {
  assessmentRepositoryId: string;
  baselineSha: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_DAY = 86_400_000;

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A window and a baseline anchor pull against each other: the baseline is the
// oldest commit in the repository, so a windowed walk can never reach it. The
// window is therefore withheld until the baseline is stored, which guarantees at
// least one unbounded walk marks it correctly.
/** Where an incremental commit walk should restart, and where the baseline sits. */
export async function readAssessmentCommitWatermark({
  assessmentRepositoryId,
  baselineSha,
  database = dbRead,
}: ReadAssessmentCommitWatermarkInput): Promise<AssessmentCommitWatermark> {
  const [latest] = await database
    .select({ committedAt: max(assessmentCommit.committedAt) })
    .from(assessmentCommit)
    .where(eq(assessmentCommit.assessmentRepositoryId, assessmentRepositoryId));

  const latestCommittedAt = latest?.committedAt ?? null;
  if (latestCommittedAt === null || baselineSha === null) {
    return { since: null, baselineCommittedAt: null };
  }

  const [baseline] = await database
    .select({ committedAt: assessmentCommit.committedAt })
    .from(assessmentCommit)
    .where(
      and(
        eq(assessmentCommit.assessmentRepositoryId, assessmentRepositoryId),
        eq(assessmentCommit.sha, baselineSha),
      ),
    )
    .limit(1);

  if (!baseline) return { since: null, baselineCommittedAt: null };

  // Overlapped by a day, because a rebase can rewrite commits older than the
  // newest one already stored.
  const since = new Date(
    latestCommittedAt.getTime() -
      ASSESSMENT_COMMIT_SYNC_OVERLAP_DAYS * MILLISECONDS_PER_DAY,
  );

  return {
    since: since.toISOString(),
    baselineCommittedAt: baseline.committedAt.toISOString(),
  };
}
