import { and, eq, lte, sql } from "drizzle-orm";
import type { IngestedAssessmentPullRequest } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentPullRequest } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpsertAssessmentPullRequestInput = {
  assessmentRepositoryId: string;
  pullRequest: IngestedAssessmentPullRequest;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Guarded on GitHub's own updated_at rather than on arrival order: the reconcile
// runs in a different function from the delivery handler and does not share its
// concurrency slot, so a slow reconcile must not overwrite a newer webhook.
// The size columns are only written when the source carried them, because
// `pulls.list` returns a summary and zeroing stored numbers is worse than
// leaving them.
/** Store one pull request, declining to write over a fresher copy of it. */
export async function upsertAssessmentPullRequest({
  assessmentRepositoryId,
  pullRequest,
  database = db,
}: UpsertAssessmentPullRequestInput): Promise<string | null> {
  const { stats } = pullRequest;

  const [written] = await database
    .insert(assessmentPullRequest)
    .values({
      assessmentRepositoryId,
      number: pullRequest.number,
      title: pullRequest.title,
      body: pullRequest.body,
      state: pullRequest.state,
      isDraft: pullRequest.isDraft,
      headSha: pullRequest.headSha,
      headRef: pullRequest.headRef,
      ...(stats === null
        ? {}
        : {
            additions: stats.additions,
            deletions: stats.deletions,
            changedFileCount: stats.changedFileCount,
            commitCount: stats.commitCount,
          }),
      openedAt: pullRequest.openedAt,
      mergedAt: pullRequest.mergedAt,
      closedAt: pullRequest.closedAt,
      githubUpdatedAt: pullRequest.githubUpdatedAt,
    })
    .onConflictDoUpdate({
      target: [
        assessmentPullRequest.assessmentRepositoryId,
        assessmentPullRequest.number,
      ],
      set: {
        title: sql`excluded.title`,
        body: sql`excluded.body`,
        state: sql`excluded.state`,
        isDraft: sql`excluded.is_draft`,
        headSha: sql`excluded.head_sha`,
        headRef: sql`excluded.head_ref`,
        ...(stats === null
          ? {}
          : {
              additions: sql`excluded.additions`,
              deletions: sql`excluded.deletions`,
              changedFileCount: sql`excluded.changed_file_count`,
              commitCount: sql`excluded.commit_count`,
            }),
        openedAt: sql`excluded.opened_at`,
        mergedAt: sql`excluded.merged_at`,
        closedAt: sql`excluded.closed_at`,
        githubUpdatedAt: sql`excluded.github_updated_at`,
      },
      setWhere: lte(
        assessmentPullRequest.githubUpdatedAt,
        sql`excluded.github_updated_at`,
      ),
    })
    .returning({ id: assessmentPullRequest.id });

  if (written) return written.id;

  // The guard declined the write, so nothing was returned but the row is there
  // and its id is what the review path needs.
  const [existing] = await database
    .select({ id: assessmentPullRequest.id })
    .from(assessmentPullRequest)
    .where(
      and(
        eq(assessmentPullRequest.assessmentRepositoryId, assessmentRepositoryId),
        eq(assessmentPullRequest.number, pullRequest.number),
      ),
    )
    .limit(1);

  return existing?.id ?? null;
}
