import { GITHUB_BASE_URL } from "@/lib/constants/github";
import type { SearchTerminalRepository } from "@/lib/schemas";
import type { CandidateRepository } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// owner and name are composed into both a label and a URL here rather than
// twice on the client, since neither table stores either one.
/** Narrow one repository to the fields a card renders. */
export function toSearchTerminalRepository(
  repository: CandidateRepository,
): SearchTerminalRepository {
  return {
    githubRepositoryId: repository.githubRepositoryId,
    nameWithOwner: `${repository.ownerLogin}/${repository.name}`,
    url: `${GITHUB_BASE_URL}/${repository.ownerLogin}/${repository.name}`,
    description: repository.description,
    languages: repository.languages,
    topics: repository.topics,
    stargazerCount: repository.stargazerCount,
    candidateCommitCount: repository.candidateCommitCount,
    lastActiveAt: repository.lastActiveAt?.toISOString() ?? null,
    isMatched: repository.isMatched,
  };
}
