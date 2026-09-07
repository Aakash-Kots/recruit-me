import { toNullableDate } from "@/lib/helpers/common/to-nullable-date";
import type { GithubPullRequestObject } from "@/lib/schemas";
import type {
  IngestedAssessmentPullRequest,
  IngestedPullRequestStats,
} from "@/lib/types/assessments";
import { toPullRequestState } from "./to-pull-request-state";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// All four or none: a partial set would write a size against a file count that
// does not belong to it, which reads as a real measurement rather than a gap.
/** Read the size fields of a full pull request object, or null on a summary. */
function toPullRequestStats(
  pullRequest: GithubPullRequestObject,
): IngestedPullRequestStats | null {
  const { additions, deletions, changed_files, commits } = pullRequest;

  if (
    additions === undefined ||
    deletions === undefined ||
    changed_files === undefined ||
    commits === undefined
  ) {
    return null;
  }

  return {
    additions,
    deletions,
    changedFileCount: changed_files,
    commitCount: commits,
  };
}

// One mapper for the webhook and the REST reconcile: they carry the same object,
// and the reconcile's summary form differs only by omitting the size fields.
/** Map one GitHub pull request object to a row, with its state derived. */
export function toAssessmentPullRequest(
  pullRequest: GithubPullRequestObject,
): IngestedAssessmentPullRequest {
  const mergedAt = toNullableDate(pullRequest.merged_at);

  return {
    number: pullRequest.number,
    title: pullRequest.title,
    body: pullRequest.body ?? null,
    state: toPullRequestState({ state: pullRequest.state, mergedAt }),
    isDraft: pullRequest.draft ?? false,
    headSha: pullRequest.head.sha,
    headRef: pullRequest.head.ref,
    stats: toPullRequestStats(pullRequest),
    openedAt: new Date(pullRequest.created_at),
    mergedAt,
    closedAt: toNullableDate(pullRequest.closed_at),
    githubUpdatedAt: new Date(pullRequest.updated_at),
  };
}
