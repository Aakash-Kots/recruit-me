import type { ResumeRevisionHeader } from "@/lib/types/resume-revision";
import { type DbOrTransaction } from "@/server/db/client";
import { findCandidateProfileDetails } from "@/server/services/candidate-profile/find-candidate-profile-details";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildRevisionHeaderInput = {
  userId: string;
  name: string;
  email: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Compose the PDF header from the account identity and the profile details, the
 * two sources the resume itself never carries (name/email live on the user row).
 */
export async function buildRevisionHeader(
  input: BuildRevisionHeaderInput,
): Promise<ResumeRevisionHeader> {
  const details = await findCandidateProfileDetails({
    userId: input.userId,
    database: input.database,
  });

  return {
    name: input.name,
    email: input.email,
    headline: details.headline,
    location: details.location,
  };
}
