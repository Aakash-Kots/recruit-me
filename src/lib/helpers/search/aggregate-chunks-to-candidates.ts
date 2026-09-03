import { CHUNK_EVIDENCE_FAMILIES } from "@/lib/constants/chunks";
import {
  SEARCH_EVIDENCE_FAMILY_BONUS,
  SEARCH_EVIDENCE_FAMILY_BONUS_MAX_FAMILIES,
  SEARCH_MATCHED_CHUNKS_PER_CANDIDATE,
} from "@/lib/constants/search";
import type { ChunkType } from "@/lib/enums/chunks";
import type { AggregatedCandidate, FusedChunk } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Tie-broken on id because RRF scores are rank-derived and tie constantly, and
// two identical searches must return the same evidence.
/** One chunk of each type first, then the best of the rest, up to the limit. */
function selectDiverseChunks(chunks: FusedChunk[]): FusedChunk[] {
  const ranked = [...chunks].sort(
    (left, right) =>
      right.fusedScore - left.fusedScore || left.id.localeCompare(right.id),
  );

  // Without this a profile's twenty claim chunks take every slot, so the reranker
  // is handed one-line assertions and every result card reads "Claim".
  const seenTypes = new Set<ChunkType>();
  const typeLeaders = ranked.filter((chunk) => {
    if (seenTypes.has(chunk.chunkType)) return false;
    seenTypes.add(chunk.chunkType);
    return true;
  });

  const leaderIds = new Set(typeLeaders.map((chunk) => chunk.id));
  return [
    ...typeLeaders,
    ...ranked.filter((chunk) => !leaderIds.has(chunk.id)),
  ].slice(0, SEARCH_MATCHED_CHUNKS_PER_CANDIDATE);
}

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
      const matchedEvidenceFamilyCount = new Set(
        candidateChunks.map((chunk) => CHUNK_EVIDENCE_FAMILIES[chunk.chunkType]),
      ).size;

      // Matching on a resume role and a repository summary means the claim and the
      // code agree, which is real evidence — but the bonus stays small enough to
      // move a few rank positions and never to overturn a better match.
      const bonusFamilies =
        Math.min(
          matchedEvidenceFamilyCount,
          SEARCH_EVIDENCE_FAMILY_BONUS_MAX_FAMILIES,
        ) - 1;

      return {
        candidateProfileId,
        score: bestScore + bonusFamilies * SEARCH_EVIDENCE_FAMILY_BONUS,
        matchedChunks: selectDiverseChunks(candidateChunks),
        matchedEvidenceFamilyCount,
      };
    },
  );

  return candidates.sort(
    (left, right) =>
      right.score - left.score ||
      left.candidateProfileId.localeCompare(right.candidateProfileId),
  );
}
