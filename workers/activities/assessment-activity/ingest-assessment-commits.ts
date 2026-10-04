import { ASSESSMENT_COMMIT_PAGE_LIMIT } from "@/lib/constants/assessments";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { isCommitAfterDeadline } from "@/lib/helpers/assessments/is-commit-after-deadline";
import { markBaselineCommits } from "@/lib/helpers/assessments/mark-baseline-commits";
import { pickCaptureConfigChange } from "@/lib/helpers/assessments/pick-capture-config-change";
import { toAssessmentCommit } from "@/lib/helpers/assessments/to-assessment-commit";
import { toNullableDate } from "@/lib/helpers/common/to-nullable-date";
import { buildAssessmentCommitsQuery } from "@/lib/helpers/github/build-assessment-commits-query";
import { buildCaptureConfigHistoryQuery } from "@/lib/helpers/github/build-capture-config-history-query";
import type { AssessmentActivityContext } from "@/lib/types/assessments";
import type {
  AssessmentCommitNode,
  CaptureConfigCommitNode,
  GithubRateLimitStatus,
} from "@/lib/types/github";
import { createInstallationToken } from "@/server/github/app-auth";
import { githubGraphqlRequest } from "@/server/github/graphql-client";
import { readAssessmentCommitWatermark } from "@/server/services/assessment-activity/read-commit-watermark";
import { recordCaptureConfigChange } from "@/server/services/assessment-activity/record-capture-config-change";
import { upsertAssessmentCommits } from "@/server/services/assessment-activity/upsert-commits";
import { sendAttemptCaptureScopeAppended } from "@/server/services/capture/send-attempt-capture-scope-appended";
import { assertRateLimitHeadroom } from "../github/assert-rate-limit-headroom";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IngestAssessmentCommitsInput = {
  context: AssessmentActivityContext;
  /** A fully qualified ref such as `refs/heads/main`. */
  qualifiedRef: string;
  /** When the server received the push; null for a reconcile, which flags nothing late. */
  receivedAt: Date | null;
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

type CaptureConfigHistory = {
  nodes: (CaptureConfigCommitNode | null)[];
};

type CaptureConfigHistoryResponse = {
  repository: {
    baseline: { committedDate?: string } | null;
    ref: {
      target: Record<string, CaptureConfigHistory | undefined> | null;
    } | null;
  } | null;
  rateLimit: GithubRateLimitStatus | null;
};

type DetectCaptureConfigChangeInput = {
  context: AssessmentActivityContext;
  captureSettingsSha: string;
  qualifiedRef: string;
  accessToken: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Runs on every walk, webhook or reconcile alike, so a push that edits the capture
// settings is flagged the same way however its commits reached us.
/** Record the newest post-baseline commit on a ref that touched capture config. */
async function detectCaptureConfigChange({
  context,
  captureSettingsSha,
  qualifiedRef,
  accessToken,
}: DetectCaptureConfigChangeInput): Promise<void> {
  const { query, variables } = buildCaptureConfigHistoryQuery({
    ownerLogin: context.ownerLogin,
    repositoryName: context.repositoryName,
    qualifiedRef,
    captureSettingsSha,
  });
  const { data, rateLimit } =
    await githubGraphqlRequest<CaptureConfigHistoryResponse>({
      query,
      variables,
      accessToken,
    });
  assertRateLimitHeadroom(rateLimit);

  const target = data.repository?.ref?.target;
  if (!target) return;

  const change = pickCaptureConfigChange({
    commits: Object.values(target).flatMap((history) =>
      (history?.nodes ?? []).filter(
        (node): node is CaptureConfigCommitNode => node !== null,
      ),
    ),
    captureSettingsSha,
    baselineCommittedAt: data.repository?.baseline?.committedDate ?? null,
  });
  if (change) {
    await recordCaptureConfigChange({
      assessmentRepositoryId: context.assessmentRepositoryId,
      change,
    });
  }
}

// The token is minted here rather than passed in: it must never cross a step
// boundary, where it would be checkpointed into run state.
/** Walk one ref's history since the watermark and store what it holds. */
export async function ingestAssessmentCommits({
  context,
  qualifiedRef,
  receivedAt,
}: IngestAssessmentCommitsInput): Promise<number> {
  const accessToken = await createInstallationToken({
    installationId: context.installationId,
    repositoryNames: [context.repositoryName],
  });

  const watermark = await readAssessmentCommitWatermark({
    assessmentRepositoryId: context.assessmentRepositoryId,
    baselineSha: context.baselineSha,
  });

  // One push brings every commit in the walk, so they share its lateness.
  const isAfterDeadline = isCommitAfterDeadline({
    timedDueAt: context.timedDueAt,
    receivedAt,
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
            isAfterDeadline,
          }),
        ),
      baselineSha: context.baselineSha,
      baselineCommittedAt: toNullableDate(watermark.baselineCommittedAt),
    });

    stored += await upsertAssessmentCommits({
      assessmentRepositoryId: context.assessmentRepositoryId,
      commits,
    });

    if (!history.pageInfo.hasNextPage) break;
    cursor = history.pageInfo.endCursor;
    page += 1;
  }

  // A capped walk must never be silent: the metrics it feeds would read low with
  // nothing anywhere saying why.
  if (page >= ASSESSMENT_COMMIT_PAGE_LIMIT) {
    console.warn(
      `[assessment-activity] Commit walk capped at ${ASSESSMENT_COMMIT_PAGE_LIMIT} pages for ${context.ownerLogin}/${context.repositoryName} on ${qualifiedRef}`,
    );
  }

  // A commit pushed after the last hook changes the scope with no hook to say so.
  if (stored > 0) {
    await sendAttemptCaptureScopeAppended({
      assessmentId: context.assessmentId,
      scopeKind: CaptureScopeKind.Assessment,
    });
  }

  if (context.captureSettingsSha !== null) {
    await detectCaptureConfigChange({
      context,
      captureSettingsSha: context.captureSettingsSha,
      qualifiedRef,
      accessToken,
    });
  }
  return stored;
}
