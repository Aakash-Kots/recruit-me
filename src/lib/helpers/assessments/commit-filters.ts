import type { CountedCommitFlags } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// One decision about what counts as the candidate's own work, shared by the
// code-shape metrics, the eval inputs and the capture projector so they never disagree.
/** Whether a commit is candidate work: authored by them, not template, not a merge. */
export function isCountedCandidateCommit(commit: CountedCommitFlags): boolean {
  return (
    commit.isCandidateAuthored && !commit.isBaseline && !commit.isMergeCommit
  );
}
