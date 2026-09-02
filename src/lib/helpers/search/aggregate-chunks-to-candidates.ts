import {
  SEARCH_CHUNK_TYPE_BONUS,
  SEARCH_CHUNK_TYPE_BONUS_MAX_TYPES,
  SEARCH_MATCHED_CHUNKS_PER_CANDIDATE,
} from "@/lib/constants/search";
import type { AggregatedCandidate, FusedChunk } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Collapse fused chunks onto the people they belong to, best evidence first. */
export function aggregateChunksToCandidates(
  chunks: FusedChunk[],
): AggregatedCandidate[] {
  const byCandidate = new Map<string, FusedChunk[]>();
  for (const chunk of chunks) {
    byCandidate.set(chunk.candidateProfileId, [
      ...(byCandidate.get(chunk.candidateProfileId) ?? []),
      chunk,
    ]);
  }

  const candidates = [...byCandidate.entries()].map(
    ([candidateProfileId, candidateChunks]) => {
      // Max, not sum. Summing would rank someone with forty commit clusters above
      // a better-matched person with three, measuring how much they commit rather
      // than how well they match this query.
      const bestScore = Math.max(
        ...candidateChunks.map((chunk) => chunk.fusedScore),
      );
      const matchedChunkTypeCount = new Set(
        candidateChunks.map((chunk) => chunk.chunkType),
      ).size;

      // Matching on a resume role and a repository summary means the claim and the
      // code agree, which is real evidence — but the bonus stays small enough to
      // move a few rank positions and never to overturn a better match.
      const bonusTypes =
        Math.min(matchedChunkTypeCount, SEARCH_CHUNK_TYPE_BONUS_MAX_TYPES) - 1;

      return {
        candidateProfileId,
        score: bestScore + bonusTypes * SEARCH_CHUNK_TYPE_BONUS,
        matchedChunks: [...candidateChunks]
          .sort((left, right) => right.fusedScore - left.fusedScore)
          .slice(0, SEARCH_MATCHED_CHUNKS_PER_CANDIDATE),
        matchedChunkTypeCount,
      };
    },
  );

  return candidates.sort(
    (left, right) =>
      right.score - left.score ||
      left.candidateProfileId.localeCompare(right.candidateProfileId),
  );
}
