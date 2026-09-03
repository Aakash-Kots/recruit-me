import { CLAIM_CHUNK_MAX_PER_PROFILE } from "@/lib/constants/chunks";
import type {
  ClaimChunkPair,
  ClaimChunkSelection,
  ClaimChunkSelectionInput,
} from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Order a claim sorts under, most recent work first, nulls last. */
function toRecencyRank(pair: ClaimChunkPair): number {
  if (pair.claim.isCurrent) return Number.POSITIVE_INFINITY;
  return pair.claim.assertedUntil?.getTime() ?? Number.NEGATIVE_INFINITY;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Skills-section claims are dropped: their statement is literally "Lists X as a
// skill", which the resume_summary chunk and profile_chunk.languages already
// carry. Chunking them would be pure retrieval volume for no new signal.
//
// Verifiability is deliberately not filtered on. Scale and outcome claims are
// never verifiable and carry the most distinctive phrasing on the resume, which
// is exactly the query shape retrieval misses today.
/** Choose which claims earn a chunk, deterministically and within the cap. */
export function selectClaimsForChunking(
  input: ClaimChunkSelectionInput,
): ClaimChunkSelection {
  const experiencesById = new Map(
    input.experiences.map((experience) => [experience.id, experience]),
  );

  const pairs = input.claims.flatMap<ClaimChunkPair>((claim) => {
    if (claim.resumeExperienceId === null) return [];
    const experience = experiencesById.get(claim.resumeExperienceId);
    // A claim whose role has gone is mid-re-parse; the next rebuild catches it.
    return experience ? [{ claim, experience }] : [];
  });

  // Fully ordered down to the claim id, so the cap keeps the same set every run
  // and an unchanged profile does not churn chunks in and out of the index.
  const ranked = [...pairs].sort(
    (left, right) =>
      toRecencyRank(right) - toRecencyRank(left) ||
      left.experience.displayOrder - right.experience.displayOrder ||
      left.claim.id.localeCompare(right.claim.id),
  );

  return {
    selected: ranked.slice(0, CLAIM_CHUNK_MAX_PER_PROFILE),
    cappedCount: Math.max(0, ranked.length - CLAIM_CHUNK_MAX_PER_PROFILE),
  };
}
