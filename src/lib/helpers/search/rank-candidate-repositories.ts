import { SEARCH_RESULT_REPOSITORY_LIMIT } from "@/lib/constants/search";
import type { CandidateRepository } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Stars are deliberately not a term. A repository's popularity is a fact about
// its reach, not about this candidate's work, and ranking on it puts the
// repository they landed one fix in above the one they built.
/** Order one person's repositories the way a card reads them, and cap the list. */
export function rankCandidateRepositories(
  repositories: CandidateRepository[],
): CandidateRepository[] {
  return [...repositories]
    .sort(
      (left, right) =>
        Number(right.isMatched) - Number(left.isMatched) ||
        right.candidateCommitCount - left.candidateCommitCount ||
        (right.lastActiveAt?.getTime() ?? 0) -
          (left.lastActiveAt?.getTime() ?? 0) ||
        // Tie-broken on id, or two identical searches return two different cards.
        left.githubRepositoryId.localeCompare(right.githubRepositoryId),
    )
    .slice(0, SEARCH_RESULT_REPOSITORY_LIMIT);
}
