import { desc, eq } from "drizzle-orm";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { PullRequestReviewState } from "@/lib/enums/assessments";
import {
  resolveLatestCheckRuns,
  resolvePullRequestCiVerdict,
} from "@/lib/helpers/assessments/resolve-latest-check-runs";
import {
  toStoredCheckRunConclusion,
  toStoredCheckRunStatus,
} from "@/lib/helpers/assessments/to-check-run-state";
import { toStoredPullRequestReviewState } from "@/lib/helpers/assessments/to-pull-request-review-state";
import { toStoredPullRequestState } from "@/lib/helpers/assessments/to-pull-request-state";
import type {
  AssessmentCheckRunCandidate,
  AssessmentPullRequestView,
} from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentCheckRun,
  assessmentPullRequest,
  assessmentPullRequestReview,
} from "@/server/db/schema";
import {
  findAssessmentForOrganization,
  findAssessmentRepository,
} from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListAssessmentPullRequestViewsInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

type PullRequestReviewTally = {
  reviewCount: number;
  changesRequestedCount: number;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Business-only: the candidate mirror carries metrics alone, so no pull request
// row and no timestamp finer than a date ever reaches them. Drafts are listed
// but flagged, because the metrics exclude them and the difference has to be
// visible rather than look like a missing row.
/** Every pull request of an assessment, with its checks and review tallies. */
export async function listAssessmentPullRequestViews({
  organizationId,
  actorUserId,
  assessmentId,
  database = dbRead,
}: ListAssessmentPullRequestViewsInput): Promise<AssessmentPullRequestView[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  const repository = await findAssessmentRepository({ assessmentId, database });
  if (repository === null) return [];

  const [pullRequestRows, checkRunRows, reviewRows] = await Promise.all([
    database
      .select()
      .from(assessmentPullRequest)
      .where(eq(assessmentPullRequest.assessmentRepositoryId, repository.id))
      .orderBy(desc(assessmentPullRequest.number)),
    database
      .select({
        githubCheckRunId: assessmentCheckRun.githubCheckRunId,
        headSha: assessmentCheckRun.headSha,
        name: assessmentCheckRun.name,
        status: assessmentCheckRun.status,
        conclusion: assessmentCheckRun.conclusion,
        htmlUrl: assessmentCheckRun.htmlUrl,
      })
      .from(assessmentCheckRun)
      .where(eq(assessmentCheckRun.assessmentRepositoryId, repository.id)),
    database
      .select({
        pullRequestId: assessmentPullRequestReview.pullRequestId,
        state: assessmentPullRequestReview.state,
      })
      .from(assessmentPullRequestReview)
      .innerJoin(
        assessmentPullRequest,
        eq(assessmentPullRequest.id, assessmentPullRequestReview.pullRequestId),
      )
      .where(eq(assessmentPullRequest.assessmentRepositoryId, repository.id)),
  ]);

  const checkRunCandidates: AssessmentCheckRunCandidate[] = checkRunRows.map(
    (run) => ({
      githubCheckRunId: run.githubCheckRunId,
      headSha: run.headSha,
      name: run.name,
      status: toStoredCheckRunStatus(run.status),
      conclusion: toStoredCheckRunConclusion(run.conclusion),
      htmlUrl: run.htmlUrl,
    }),
  );

  const tallyByPullRequestId = new Map<string, PullRequestReviewTally>();
  for (const review of reviewRows) {
    const held = tallyByPullRequestId.get(review.pullRequestId) ?? {
      reviewCount: 0,
      changesRequestedCount: 0,
    };
    tallyByPullRequestId.set(review.pullRequestId, {
      reviewCount: held.reviewCount + 1,
      changesRequestedCount:
        held.changesRequestedCount +
        (toStoredPullRequestReviewState(review.state) ===
        PullRequestReviewState.ChangesRequested
          ? 1
          : 0),
    });
  }

  return pullRequestRows.map((pullRequest) => {
    const checkRuns = resolveLatestCheckRuns({
      runs: checkRunCandidates,
      headSha: pullRequest.headSha,
    });
    const tally = tallyByPullRequestId.get(pullRequest.id);

    return {
      number: pullRequest.number,
      title: pullRequest.title,
      // Derived rather than stored: GitHub's pull request URL is the repository
      // URL plus the number, and it never changes once the row exists.
      htmlUrl: `${repository.htmlUrl}/pull/${pullRequest.number}`,
      state: toStoredPullRequestState(pullRequest.state),
      isDraft: pullRequest.isDraft,
      additions: pullRequest.additions,
      deletions: pullRequest.deletions,
      changedFileCount: pullRequest.changedFileCount,
      commitCount: pullRequest.commitCount,
      reviewCount: tally?.reviewCount ?? 0,
      changesRequestedCount: tally?.changesRequestedCount ?? 0,
      ciVerdict: resolvePullRequestCiVerdict(checkRuns),
      checkRuns,
      openedAt: pullRequest.openedAt,
      mergedAt: pullRequest.mergedAt,
    };
  });
}
