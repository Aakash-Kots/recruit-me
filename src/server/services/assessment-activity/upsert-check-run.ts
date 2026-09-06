import { sql } from "drizzle-orm";
import type { IngestedAssessmentCheckRun } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentCheckRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpsertAssessmentCheckRunsInput = {
  assessmentRepositoryId: string;
  checkRuns: readonly IngestedAssessmentCheckRun[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Plural because one service serves both paths: a `check_run` delivery carries
// exactly one run, and a completed `check_suite` is backfilled with all of them.
/** Store check runs, replacing what an earlier state of the same run said. */
export async function upsertAssessmentCheckRuns({
  assessmentRepositoryId,
  checkRuns,
  database = db,
}: UpsertAssessmentCheckRunsInput): Promise<number> {
  if (checkRuns.length === 0) return 0;

  await database
    .insert(assessmentCheckRun)
    .values(
      checkRuns.map((checkRun) => ({
        assessmentRepositoryId,
        githubCheckRunId: checkRun.githubCheckRunId,
        headSha: checkRun.headSha,
        name: checkRun.name,
        status: checkRun.status,
        conclusion: checkRun.conclusion,
        startedAt: checkRun.startedAt,
        completedAt: checkRun.completedAt,
        htmlUrl: checkRun.htmlUrl,
      })),
    )
    .onConflictDoUpdate({
      target: [
        assessmentCheckRun.assessmentRepositoryId,
        assessmentCheckRun.githubCheckRunId,
      ],
      // A run is delivered once queued and again once completed, so every
      // mutable column moves with the latest state of that same run id.
      set: {
        headSha: sql`excluded.head_sha`,
        name: sql`excluded.name`,
        status: sql`excluded.status`,
        conclusion: sql`excluded.conclusion`,
        startedAt: sql`excluded.started_at`,
        completedAt: sql`excluded.completed_at`,
        htmlUrl: sql`excluded.html_url`,
      },
    });

  return checkRuns.length;
}
