import { GITHUB_BASE_URL } from "@/lib/constants/github";
import type { SearchTerminalResult } from "@/lib/schemas";
import type { SearchResult } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A projection, not a copy: recall carries fifty hydrated candidates with full
// chunk text and raw fusion scores, none of which the terminal renders. The
// Date also has to become a string, because it survives JSON in neither
// direction and an implicit conversion only fails once evidence is expanded.
/** Narrow one scored result to the fields the terminal stream carries. */
export function toSearchTerminalResult(
  result: SearchResult,
): SearchTerminalResult {
  return {
    candidateProfileId: result.candidateProfileId,
    userId: result.userId,
    name: result.name,
    headline: result.headline,
    location: result.location,
    yearsExperience: result.yearsExperience,
    finalScore: result.finalScore,
    scoreBreakdown: result.scoreBreakdown,
    claimVerdicts: result.claimVerdicts.map((verdict) => ({
      profileClaimId: verdict.profileClaimId,
      claimType: verdict.claimType,
      statement: verdict.statement,
      subject: verdict.subject,
      verdict: verdict.verdict,
      confidence: verdict.confidence,
      rationale: verdict.rationale,
      adjudicatedAt: verdict.adjudicatedAt.toISOString(),
    })),
    citedEvidence: result.citedEvidence,
    matchedChunks: result.matchedChunks.map((chunk) => ({
      id: chunk.id,
      chunkType: chunk.chunkType,
      content: chunk.content,
    })),
    // owner and name are composed into both a label and a URL here rather than
    // twice on the client, since neither table stores either one.
    repositories: result.repositories.map((repository) => ({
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
    })),
  };
}
