import { sql } from "drizzle-orm";
import { GITHUB_COMMIT_MESSAGE_LIMIT } from "@/lib/constants/github";
import type { IngestedAssessmentCommit } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentCommit } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpsertAssessmentCommitsInput = {
  assessmentRepositoryId: string;
  commits: readonly IngestedAssessmentCommit[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Commits are upserted rather than replaced, so a metric can always be shown the
// row it counted. An amended commit keeps its sha and can change its stats,
// which is why every stat column is taken from the incoming row.
/** Store one page of a ref's commits, keeping what an earlier walk established. */
export async function upsertAssessmentCommits({
  assessmentRepositoryId,
  commits,
  database = db,
}: UpsertAssessmentCommitsInput): Promise<number> {
  if (commits.length === 0) return 0;

  await database
    .insert(assessmentCommit)
    .values(
      commits.map((commit) => ({
        assessmentRepositoryId,
        sha: commit.sha,
        message: commit.message.slice(0, GITHUB_COMMIT_MESSAGE_LIMIT),
        authoredAt: commit.authoredAt,
        committedAt: commit.committedAt,
        additions: commit.additions,
        deletions: commit.deletions,
        changedFileCount: commit.changedFileCount,
        isCandidateAuthored: commit.isCandidateAuthored,
        isBaseline: commit.isBaseline,
        isMergeCommit: commit.isMergeCommit,
        afterDeadline: commit.isAfterDeadline,
      })),
    )
    .onConflictDoUpdate({
      target: [assessmentCommit.assessmentRepositoryId, assessmentCommit.sha],
      set: {
        message: sql`excluded.message`,
        authoredAt: sql`excluded.authored_at`,
        committedAt: sql`excluded.committed_at`,
        additions: sql`excluded.additions`,
        deletions: sql`excluded.deletions`,
        changedFileCount: sql`excluded.changed_file_count`,
        isCandidateAuthored: sql`excluded.is_candidate_authored`,
        // Sticky, unlike the rest: a windowed walk cannot reach the baseline and
        // computes false, which must not undo what an unbounded walk got right.
        isBaseline: sql`${assessmentCommit.isBaseline} or excluded.is_baseline`,
        isMergeCommit: sql`excluded.is_merge_commit`,
        // afterDeadline is left out: the first push to bring a commit decides it,
        // and a later walk that re-sees the commit must not clear or set it.
      },
    });

  return commits.length;
}
