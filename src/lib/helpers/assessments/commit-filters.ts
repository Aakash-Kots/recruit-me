import type { CountedCommitFlags } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// One decision about what counts as the candidate's own work, shared by the
// code-shape metrics and the workbench coverage read so the two never disagree.
/** Whether a commit is candidate work: authored by them, not template, not a merge. */
export function isCountedCandidateCommit(commit: CountedCommitFlags): boolean {
  return (
    commit.isCandidateAuthored && !commit.isBaseline && !commit.isMergeCommit
  );
}
