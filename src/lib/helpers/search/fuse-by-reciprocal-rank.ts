import { SEARCH_RRF_K } from "@/lib/constants/search";
import type { FusedChunk, RankedChunk } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Ranks only, never raw scores. Cosine similarity is bounded and corpus-shaped
// while ts_rank is unbounded and document-length-shaped, so any weighted blend of
// the two needs constants that rot silently as the corpus grows.
/** Fuse ranked lists by reciprocal rank, best first. */
export function fuseByReciprocalRank(lists: RankedChunk[][]): FusedChunk[] {
  const fused = new Map<string, FusedChunk>();

  for (const list of lists) {
    list.forEach((chunk, index) => {
      const current = fused.get(chunk.id);
      const contribution = 1 / (SEARCH_RRF_K + index + 1);
      fused.set(chunk.id, {
        id: chunk.id,
        candidateProfileId: chunk.candidateProfileId,
        chunkType: chunk.chunkType,
        sourceId: chunk.sourceId,
        fusedScore: (current?.fusedScore ?? 0) + contribution,
      });
    });
  }

  // Tie-broken on id because otherwise the order of genuinely tied chunks follows
  // Map insertion order, which follows whichever retrieval path resolved first —
  // making two identical searches return two different orderings.
  return [...fused.values()].sort(
    (left, right) =>
      right.fusedScore - left.fusedScore || left.id.localeCompare(right.id),
  );
}
