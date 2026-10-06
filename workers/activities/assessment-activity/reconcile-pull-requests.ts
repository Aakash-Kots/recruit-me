import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { toAssessmentPullRequest } from "@/lib/helpers/assessments/to-assessment-pull-request";
import { toAssessmentPullRequestReview } from "@/lib/helpers/assessments/to-assessment-review";
import {
  githubPullRequestObjectSchema,
  githubPullRequestReviewObjectSchema,
} from "@/lib/schemas";
import { db } from "@/server/db/client";
import { publishAssessmentActivitySignal } from "@/server/assessment-activity-bus";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import {
  findAssessmentActivityContextByAssessment,
  listAssessmentPullRequestRefs,
} from "@/server/services/assessment-activity/helpers";
import { upsertAssessmentPullRequest } from "@/server/services/assessment-activity/upsert-pull-request";
import { upsertAssessmentReview } from "@/server/services/assessment-activity/upsert-review";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReconcilePullRequestsActivityInput = {
  assessmentId: string;
};

type ReconcilePullRequestsActivityResult = {
  pullRequestCount: number;
  reviewCount: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The backstop for the two known races: a review delivered before its pull
// request, and a push that fired while provisioning had not yet written the
// repository row. Every write is an upsert, so re-reading costs nothing but
// requests.
/** Re-read every pull request and review from GitHub and store what is missing. */
export async function executeReconcilePullRequestsActivity({
  assessmentId,
}: ReconcilePullRequestsActivityInput): Promise<ReconcilePullRequestsActivityResult> {
  try {
    const context = await findAssessmentActivityContextByAssessment({
      assessmentId,
      database: db,
    });
    if (context === null) throw new AssessmentNotFoundError();

    const octokit = await createInstallationOctokit({
      installationId: context.installationId,
      repositoryNames: [context.repositoryName],
    });

    const listed = await octokit
      .paginate(octokit.pulls.list, {
        owner: context.ownerLogin,
        repo: context.repositoryName,
        state: "all",
      })
      .catch((error: unknown) => {
        throw toGithubRestError(error);
      });

    // `pulls.list` omits the four stat fields, so a row that has never had them
    // needs one `pulls.get` — but only that row, not one request per pull
    // request on every reconcile.
    const stored = await listAssessmentPullRequestRefs({
      assessmentRepositoryId: context.assessmentRepositoryId,
      database: db,
    });
    const statlessNumbers = new Set(
      stored.flatMap((row) =>
        row.changedFileCount === 0 && row.commitCount === 0 ? [row.number] : [],
      ),
    );

    let pullRequestCount = 0;
    let reviewCount = 0;

    for (const summary of listed) {
      const parsed = githubPullRequestObjectSchema.safeParse(summary);
      if (!parsed.success) continue;

      const needsStats =
        statlessNumbers.has(parsed.data.number) ||
        !stored.some((row) => row.number === parsed.data.number);
      const full = needsStats
        ? await octokit.pulls
            .get({
              owner: context.ownerLogin,
              repo: context.repositoryName,
              pull_number: parsed.data.number,
            })
            .then((response) =>
              githubPullRequestObjectSchema.safeParse(response.data),
            )
            .catch((error: unknown) => {
              throw toGithubRestError(error);
            })
        : null;

      const pullRequestId = await upsertAssessmentPullRequest({
        assessmentRepositoryId: context.assessmentRepositoryId,
        pullRequest: toAssessmentPullRequest(
          full?.success === true ? full.data : parsed.data,
        ),
      });
      pullRequestCount += 1;
      if (pullRequestId === null) continue;

      const reviews = await octokit
        .paginate(octokit.pulls.listReviews, {
          owner: context.ownerLogin,
          repo: context.repositoryName,
          pull_number: parsed.data.number,
        })
        .catch((error: unknown) => {
          throw toGithubRestError(error);
        });

      for (const listedReview of reviews) {
        const parsedReview =
          githubPullRequestReviewObjectSchema.safeParse(listedReview);
        if (!parsedReview.success) continue;

        const review = toAssessmentPullRequestReview({
          review: parsedReview.data,
          pullRequestNumber: parsed.data.number,
        });
        if (review === null) continue;

        const written = await upsertAssessmentReview({
          assessmentRepositoryId: context.assessmentRepositoryId,
          review,
        });
        if (written) reviewCount += 1;
      }
    }

    await publishAssessmentActivitySignal({
      assessmentId: context.assessmentId,
      source: AssessmentActivitySignalSource.Github,
    });
    return { pullRequestCount, reviewCount };
  } catch (error) {
    throw toInngestError(error);
  }
}
