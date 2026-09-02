import { listClaimsToVerify } from "@/server/services/verification/list-claims-to-verify";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListClaimsToVerifyActivityInput = {
  candidateProfileId: string;
};

// Ids only. The claim rows carry dates, and a Date crossing a step boundary
// arrives back as a string, so the adjudicating step re-reads them.
type ListClaimsToVerifyActivityResult = {
  profileClaimIds: string[];
  notVerifiableCount: number;
  cappedCount: number;
  hasSyncedEvidence: boolean;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** List the claims whose verdict is missing or stale. */
export async function executeListClaimsToVerifyActivity(
  input: ListClaimsToVerifyActivityInput,
): Promise<ListClaimsToVerifyActivityResult> {
  try {
    const selection = await listClaimsToVerify({
      candidateProfileId: input.candidateProfileId,
    });

    return {
      profileClaimIds: selection.claims.map((claim) => claim.id),
      notVerifiableCount: selection.notVerifiableCount,
      cappedCount: selection.cappedCount,
      hasSyncedEvidence: selection.hasSyncedEvidence,
    };
  } catch (error) {
    throw toInngestError(error);
  }
}
