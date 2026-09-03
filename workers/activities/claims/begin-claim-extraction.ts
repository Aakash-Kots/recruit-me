import type { ClaimExtractionGeneration } from "@/lib/types/claims";
import { beginClaimExtraction } from "@/server/services/claims/begin-claim-extraction";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BeginClaimExtractionActivityInput = {
  resumeId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Mint the generation id every claim this run asserts is stamped with. */
export async function executeBeginClaimExtractionActivity(
  input: BeginClaimExtractionActivityInput,
): Promise<ClaimExtractionGeneration> {
  try {
    return await beginClaimExtraction(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
