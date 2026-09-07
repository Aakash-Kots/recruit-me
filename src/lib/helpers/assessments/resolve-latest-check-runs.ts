import { ASSESSMENT_PASSING_CHECK_CONCLUSIONS } from "@/lib/constants/assessments";
import { CheckRunStatus, PullRequestCiVerdict } from "@/lib/enums/assessments";
import type {
  AssessmentCheckRunCandidate,
  AssessmentCheckRunView,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveLatestCheckRunsInput = {
  runs: readonly AssessmentCheckRunCandidate[];
  headSha: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Ordered by id and not by completion time: a re-run of a failing check is
// queued before it completes, so `completedAt` is null on exactly the run that
// has to win. Ids are compared as integers, which is what they are.
/** Keep one run per check name at a head SHA, the most recently created. */
export function resolveLatestCheckRuns({
  runs,
  headSha,
}: ResolveLatestCheckRunsInput): AssessmentCheckRunView[] {
  const latestByName = new Map<string, AssessmentCheckRunCandidate>();

  for (const run of runs) {
    if (run.headSha !== headSha) continue;

    const held = latestByName.get(run.name);
    if (
      held === undefined ||
      BigInt(run.githubCheckRunId) > BigInt(held.githubCheckRunId)
    ) {
      latestByName.set(run.name, run);
    }
  }

  return [...latestByName.values()]
    .map((run) => ({
      name: run.name,
      status: run.status,
      conclusion: run.conclusion,
      htmlUrl: run.htmlUrl,
    }))
    .sort((first, second) => first.name.localeCompare(second.name));
}

// A completed run whose conclusion GitHub never stated falls to failing: it
// cannot have passed a check with no result. Skipped and neutral pass, because a
// matrix leg a path filter skipped is not a candidate's failure.
/** Reduce a pull request's latest check runs to the one verdict shown against it. */
export function resolvePullRequestCiVerdict(
  runs: readonly AssessmentCheckRunView[],
): PullRequestCiVerdict {
  if (runs.length === 0) return PullRequestCiVerdict.NoRuns;

  if (runs.some((run) => run.status !== CheckRunStatus.Completed)) {
    return PullRequestCiVerdict.Running;
  }

  return runs.every(
    (run) =>
      run.conclusion !== null &&
      ASSESSMENT_PASSING_CHECK_CONCLUSIONS.includes(run.conclusion),
  )
    ? PullRequestCiVerdict.Passing
    : PullRequestCiVerdict.Failing;
}
