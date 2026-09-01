import { clearSupersededClaims } from "@/server/services/claims/clear-superseded-claims";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClearSupersededClaimsActivityInput = {
  candidateProfileId: string;
  resumeId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Drop claims from the candidate's earlier resumes before this one writes any. */
export async function executeClearSupersededClaimsActivity(
  input: ClearSupersededClaimsActivityInput,
): Promise<void> {
  try {
    await clearSupersededClaims(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
