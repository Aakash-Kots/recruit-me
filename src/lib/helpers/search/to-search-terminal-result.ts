import { toSearchTerminalRepository } from "@/lib/helpers/search/to-search-terminal-repository";
import { toSearchTerminalVerdict } from "@/lib/helpers/search/to-search-terminal-verdict";
import type { SearchTerminalResult } from "@/lib/schemas";
import type { SearchResult } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A projection, not a copy: recall carries fifty hydrated candidates with full
// chunk text and raw fusion scores, none of which the terminal renders.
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
    claimVerdicts: result.claimVerdicts.map(toSearchTerminalVerdict),
    citedEvidence: result.citedEvidence,
    matchedChunks: result.matchedChunks.map((chunk) => ({
      id: chunk.id,
      chunkType: chunk.chunkType,
      content: chunk.content,
    })),
    repositories: result.repositories.map(toSearchTerminalRepository),
  };
}
