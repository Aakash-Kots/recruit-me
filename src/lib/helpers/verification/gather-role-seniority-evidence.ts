import { CLAIM_EVIDENCE_MONTHLY_ACTIVITY_LIMIT } from "@/lib/constants/verification";
import { ClaimType } from "@/lib/enums/claims";
import { isWithinClaimWindow } from "@/lib/helpers/verification/is-within-claim-window";
import { selectClaimEvidenceCitables } from "@/lib/helpers/verification/select-claim-evidence-citables";
import { summarizeClaimEvidenceCommits } from "@/lib/helpers/verification/summarize-claim-evidence-commits";
import { toClaimWindowBounds } from "@/lib/helpers/verification/to-claim-window-bounds";
import { toUtcMonthKey } from "@/lib/helpers/verification/to-utc-month-key";
import type {
  ClaimEvidenceGatherInput,
  ClaimEvidenceMonthlyActivity,
  ClaimEvidenceSelection,
  GithubEvidenceCommit,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The consistency signal, and the only one that separates 400 commits in a
// single month from 400 spread across two years. A total alone cannot.
/** Bucket in-range commits by UTC month, most recent first. */
function buildMonthlyActivity(
  commits: GithubEvidenceCommit[],
): ClaimEvidenceMonthlyActivity[] {
  const repositoriesByMonth = new Map<string, Set<string>>();
  const countsByMonth = new Map<string, number>();

  for (const commit of commits) {
    const monthKey = toUtcMonthKey(commit.authoredAtMs);
    countsByMonth.set(monthKey, (countsByMonth.get(monthKey) ?? 0) + 1);

    const repositories = repositoriesByMonth.get(monthKey) ?? new Set<string>();
    repositories.add(commit.githubRepositoryId);
    repositoriesByMonth.set(monthKey, repositories);
  }

  return [...countsByMonth.entries()]
    .map(([monthKey, commitCount]) => ({
      monthKey,
      commitCount,
      repositoryCount: repositoriesByMonth.get(monthKey)?.size ?? 0,
    }))
    .sort((left, right) => right.monthKey.localeCompare(left.monthKey))
    .slice(0, CLAIM_EVIDENCE_MONTHLY_ACTIVITY_LIMIT);
}

/** The middle month's commit count, which one dense month cannot inflate. */
function toMedianCommitsPerActiveMonth(
  activity: ClaimEvidenceMonthlyActivity[],
): number {
  if (activity.length === 0) return 0;

  const counts = activity
    .map((month) => month.commitCount)
    .sort((left, right) => left - right);
  const middle = Math.floor(counts.length / 2);

  if (counts.length % 2 === 1) return counts[middle] ?? 0;
  return ((counts[middle - 1] ?? 0) + (counts[middle] ?? 0)) / 2;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Gather what the corpus says about a claimed role or level. Seniority is not
 * scoped to a subject, so this reads the candidate's whole history and reports
 * volume, consistency, and breadth rather than any one of them alone.
 */
export function gatherRoleSeniorityEvidence(
  input: ClaimEvidenceGatherInput,
): ClaimEvidenceSelection {
  const bounds = toClaimWindowBounds(input.window);
  const inRangeCommits = input.corpus.commits.filter(
    (commit) =>
      commit.exclusionReason === null &&
      isWithinClaimWindow(commit.authoredAtMs, bounds),
  );

  const countsByRepositoryId = new Map<string, number>();
  for (const commit of inRangeCommits) {
    countsByRepositoryId.set(
      commit.githubRepositoryId,
      (countsByRepositoryId.get(commit.githubRepositoryId) ?? 0) + 1,
    );
  }

  const touched = input.corpus.repositories
    .filter((repository) => countsByRepositoryId.has(repository.id))
    .sort((left, right) => {
      const leftCount = countsByRepositoryId.get(left.id) ?? 0;
      const rightCount = countsByRepositoryId.get(right.id) ?? 0;
      if (leftCount !== rightCount) return rightCount - leftCount;
      return left.id.localeCompare(right.id);
    });

  const citables = selectClaimEvidenceCitables({
    repositories: touched,
    commits: input.corpus.commits,
    window: input.window,
  });
  const monthlyActivity = buildMonthlyActivity(inRangeCommits);

  // Work in repositories the candidate does not own is what distinguishes a
  // contributor on a team from someone with only personal projects.
  const external = touched.filter(
    (repository) => !repository.isOwnedByCandidate,
  );

  return {
    ...citables,
    facts: {
      claimType: ClaimType.RoleSeniority,
      commits: summarizeClaimEvidenceCommits({
        commits: input.corpus.commits,
        window: input.window,
      }),
      monthlyActivity,
      medianCommitsPerActiveMonth:
        toMedianCommitsPerActiveMonth(monthlyActivity),
      ownedRepositoryCountInRange: touched.length - external.length,
      externalRepositoryCountInRange: external.length,
      externalOwnerLogins: [
        ...new Set(external.map((repository) => repository.ownerLogin)),
      ],
      distinctLanguagesInRange: [
        ...new Set(
          touched.flatMap((repository) => repository.normalizedLanguages),
        ),
      ],
    },
  };
}
