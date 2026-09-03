import { CLAIM_ADJUDICATION_CLAIMS_PER_BATCH } from "@/lib/constants/verification";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Split claim ids into the groups one adjudication step judges. Order is
 * preserved, because the workflow derives step ids from it.
 */
export function batchClaimsForAdjudication(
  profileClaimIds: string[],
): string[][] {
  return Array.from(
    {
      length: Math.ceil(
        profileClaimIds.length / CLAIM_ADJUDICATION_CLAIMS_PER_BATCH,
      ),
    },
    (_, batchIndex) =>
      profileClaimIds.slice(
        batchIndex * CLAIM_ADJUDICATION_CLAIMS_PER_BATCH,
        batchIndex * CLAIM_ADJUDICATION_CLAIMS_PER_BATCH +
          CLAIM_ADJUDICATION_CLAIMS_PER_BATCH,
      ),
  );
}
