import type { IngestedAssessmentCommit } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkBaselineCommitsInput = {
  /** Newest first, as GitHub's history returns it. */
  commits: readonly IngestedAssessmentCommit[];
  baselineSha: string | null;
  /** The baseline's commit time, for a window that never reached the SHA itself. */
  baselineCommittedAt: Date | null;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Two rules, because a windowed walk can never reach the baseline: it is the
// oldest commit in the repository. When the SHA is in the page, everything from
// it onwards is template; when it is not, the timestamp stands in. Neither
// available means nothing is marked, which counts template code as work and so
// errs toward the candidate rather than against them.
/** Mark the commits that were in the repository before the candidate could push. */
export function markBaselineCommits({
  commits,
  baselineSha,
  baselineCommittedAt,
}: MarkBaselineCommitsInput): IngestedAssessmentCommit[] {
  if (baselineSha === null) return [...commits];

  const baselineIndex = commits.findIndex(
    (commit) => commit.sha === baselineSha,
  );

  if (baselineIndex !== -1) {
    return commits.map((commit, index) => ({
      ...commit,
      isBaseline: index >= baselineIndex,
    }));
  }

  if (baselineCommittedAt === null) return [...commits];

  return commits.map((commit) => ({
    ...commit,
    isBaseline: commit.committedAt.getTime() <= baselineCommittedAt.getTime(),
  }));
}
