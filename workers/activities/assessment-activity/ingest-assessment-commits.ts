import { ASSESSMENT_COMMIT_PAGE_LIMIT } from "@/lib/constants/assessments";
import { markBaselineCommits } from "@/lib/helpers/assessments/mark-baseline-commits";
import { toAssessmentCommit } from "@/lib/helpers/assessments/to-assessment-commit";
import { toNullableDate } from "@/lib/helpers/common/to-nullable-date";
import { buildAssessmentCommitsQuery } from "@/lib/helpers/github/build-assessment-commits-query";
import type { AssessmentActivityContext } from "@/lib/types/assessments";
import type {
  AssessmentCommitNode,
  GithubRateLimitStatus,
} from "@/lib/types/github";
import { createInstallationToken } from "@/server/github/app-auth";
import { githubGraphqlRequest } from "@/server/github/graphql-client";
import { readAssessmentCommitWatermark } from "@/server/services/assessment-activity/read-commit-watermark";
import { upsertAssessmentCommits } from "@/server/services/assessment-activity/upsert-commits";
import { assertRateLimitHeadroom } from "../github/assert-rate-limit-headroom";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IngestAssessmentCommitsInput = {
  context: AssessmentActivityContext;
  /** A fully qualified ref such as `refs/heads/main`. */
  qualifiedRef: string;
};

type AssessmentCommitsResponse = {
  repository: {
    ref: {
      target: {
        history: {
          pageInfo: { hasNextPage: boolean; endCursor: string | null };
          nodes: (AssessmentCommitNode | null)[];
        };
      } | null;
    } | null;
  } | null;
  rateLimit: GithubRateLimitStatus | null;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The token is minted here rather than passed in: it must never cross a step
// boundary, where it would be checkpointed into run state.
/** Walk one ref's history since the watermark and store what it holds. */
export async function ingestAssessmentCommits({
  context,
  qualifiedRef,
}: IngestAssessmentCommitsInput): Promise<number> {
  const accessToken = await createInstallationToken({
    installationId: context.installationId,
    repositoryNames: [context.repositoryName],
  });

  const watermark = await readAssessmentCommitWatermark({
    assessmentRepositoryId: context.assessmentRepositoryId,
    baselineSha: context.baselineSha,
  });

  let cursor: string | null = null;
  let page = 0;
  let stored = 0;

  while (page < ASSESSMENT_COMMIT_PAGE_LIMIT) {
    const { query, variables } = buildAssessmentCommitsQuery({
      ownerLogin: context.ownerLogin,
      repositoryName: context.repositoryName,
      qualifiedRef,
      since: watermark.since,
      cursor,
    });

    const { data, skipped, rateLimit } =
      await githubGraphqlRequest<AssessmentCommitsResponse>({
        query,
        variables,
        accessToken,
      });

    assertRateLimitHeadroom(rateLimit);

    for (const pathError of skipped) {
      console.warn(
        `[assessment-activity] Skipped ${pathError.path}: ${pathError.type} ${pathError.message}`,
      );
    }

    // A ref that no longer exists answers null rather than erroring: a deleted
    // branch is nothing to walk, not a failed run.
    const history = data.repository?.ref?.target?.history;
    if (history === undefined || history === null) break;

    const commits = markBaselineCommits({
      commits: history.nodes
        .filter((node): node is AssessmentCommitNode => node !== null)
        .map((node) =>
          toAssessmentCommit({
            node,
            candidateGithubLogin: context.candidateGithubLogin,
          }),
        ),
      baselineSha: context.baselineSha,
      baselineCommittedAt: toNullableDate(watermark.baselineCommittedAt),
    });

    stored += await upsertAssessmentCommits({
      assessmentRepositoryId: context.assessmentRepositoryId,
      commits,
    });

    if (!history.pageInfo.hasNextPage) return stored;
    cursor = history.pageInfo.endCursor;
    page += 1;
  }

  // A capped walk must never be silent: the metrics it feeds would read low with
  // nothing anywhere saying why.
  console.warn(
    `[assessment-activity] Commit walk capped at ${ASSESSMENT_COMMIT_PAGE_LIMIT} pages for ${context.ownerLogin}/${context.repositoryName} on ${qualifiedRef}`,
  );
  return stored;
}
