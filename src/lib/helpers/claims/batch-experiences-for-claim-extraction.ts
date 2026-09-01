import { CLAIM_EXTRACTION_EXPERIENCES_PER_BATCH } from "@/lib/constants/claims";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Split experience ids into the groups one extraction call carries. Order is
 * preserved, because the workflow derives step ids from it.
 */
export function batchExperiencesForClaimExtraction(
  experienceIds: string[],
): string[][] {
  return Array.from(
    {
      length: Math.ceil(
        experienceIds.length / CLAIM_EXTRACTION_EXPERIENCES_PER_BATCH,
      ),
    },
    (_, batchIndex) =>
      experienceIds.slice(
        batchIndex * CLAIM_EXTRACTION_EXPERIENCES_PER_BATCH,
        batchIndex * CLAIM_EXTRACTION_EXPERIENCES_PER_BATCH +
          CLAIM_EXTRACTION_EXPERIENCES_PER_BATCH,
      ),
  );
}
