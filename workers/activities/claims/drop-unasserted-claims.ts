import { dropUnassertedClaims } from "@/server/services/claims/drop-unasserted-claims";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DropUnassertedClaimsActivityInput = {
  candidateProfileId: string;
  resumeId: string;
  extractionRunId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Sweep away whatever the finished extraction pass no longer asserts. */
export async function executeDropUnassertedClaimsActivity(
  input: DropUnassertedClaimsActivityInput,
): Promise<number> {
  try {
    return await dropUnassertedClaims(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
