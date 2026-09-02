import { isWithinClaimWindow } from "@/lib/helpers/verification/is-within-claim-window";
import { toClaimWindowBounds } from "@/lib/helpers/verification/to-claim-window-bounds";
import { toUtcMonthKey } from "@/lib/helpers/verification/to-utc-month-key";
import type {
  ClaimEvidenceCommitCounts,
  ClaimEvidenceWindow,
  GithubEvidenceCommit,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SummarizeClaimEvidenceCommitsInput = {
  commits: GithubEvidenceCommit[];
  window: ClaimEvidenceWindow;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Reduced rather than spread into Math.min: a candidate's history reaches six
// figures, and spreading that many arguments overflows the call stack.
/** Reduce a timestamp list to one ISO bound, or null when it is empty. */
function toIsoBound(timestampsMs: number[], keepLater: boolean): string | null {
  if (timestampsMs.length === 0) return null;

  const bound = timestampsMs.reduce((current, value) =>
    keepLater ? Math.max(current, value) : Math.min(current, value),
  );
  return new Date(bound).toISOString();
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Split a commit slice against the claimed period, reporting both halves and
 * both exclusion counts. Emitting the out-of-range half is what makes
 * `contradicted` reachable rather than the system only ever agreeing.
 */
export function summarizeClaimEvidenceCommits(
  input: SummarizeClaimEvidenceCommitsInput,
): ClaimEvidenceCommitCounts {
  let inRange = 0;
  let beforeRange = 0;
  let afterRange = 0;
  let excludedInRange = 0;
  let excludedOutOfRange = 0;
  const repositoriesInRange = new Set<string>();
  const activeMonthsInRange = new Set<string>();
  const includedMs: number[] = [];
  const inRangeMs: number[] = [];
  const bounds = toClaimWindowBounds(input.window);

  for (const commit of input.commits) {
    const isInRange = isWithinClaimWindow(commit.authoredAtMs, bounds);

    // Excluded commits are counted and never sampled: a claim backed by 400
    // commits of which 380 were discounted is a different picture entirely.
    if (commit.exclusionReason !== null) {
      if (isInRange) excludedInRange += 1;
      else excludedOutOfRange += 1;
      continue;
    }

    includedMs.push(commit.authoredAtMs);

    if (isInRange) {
      inRange += 1;
      inRangeMs.push(commit.authoredAtMs);
      repositoriesInRange.add(commit.githubRepositoryId);
      activeMonthsInRange.add(toUtcMonthKey(commit.authoredAtMs));
    } else if (bounds.fromMs !== null && commit.authoredAtMs < bounds.fromMs) {
      beforeRange += 1;
    } else {
      afterRange += 1;
    }
  }

  return {
    inRange,
    beforeRange,
    afterRange,
    excludedInRange,
    excludedOutOfRange,
    repositoryCountInRange: repositoriesInRange.size,
    firstAtIso: toIsoBound(includedMs, false),
    lastAtIso: toIsoBound(includedMs, true),
    firstInRangeAtIso: toIsoBound(inRangeMs, false),
    lastInRangeAtIso: toIsoBound(inRangeMs, true),
    activeMonthsInRange: activeMonthsInRange.size,
  };
}
