import { markClaimsExtracted } from "@/server/services/claims/mark-claims-extracted";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkClaimsExtractedActivityInput = {
  resumeId: string;
  extractError?: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Record extraction as complete or failed, reporting whether the guard passed. */
export async function executeMarkClaimsExtractedActivity(
  input: MarkClaimsExtractedActivityInput,
): Promise<boolean> {
  try {
    return await markClaimsExtracted(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
