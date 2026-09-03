import { eq } from "drizzle-orm";
import type { CandidateProfileDetails } from "@/lib/types/candidate-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile } from "@/server/db/schema";
import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetCandidateProfileDetailsInput = {
  userId: string;
  headline: string | null;
  location: string | null;
  yearsExperience: number | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Provisions the profile first, because editing these fields is often the
// earliest thing a user does and a missing row is not their mistake to see.
/** Write the candidate's hand-entered headline, location, and experience. */
export async function setCandidateProfileDetails(
  input: SetCandidateProfileDetailsInput,
): Promise<CandidateProfileDetails> {
  const database = input.database ?? db;
  const profile = await ensureCandidateProfile({
    userId: input.userId,
    database,
  });

  const [updated] = await database
    .update(candidateProfile)
    .set({
      headline: input.headline,
      location: input.location,
      yearsExperience: input.yearsExperience,
    })
    .where(eq(candidateProfile.id, profile.id))
    .returning({
      headline: candidateProfile.headline,
      location: candidateProfile.location,
      yearsExperience: candidateProfile.yearsExperience,
    });

  return {
    headline: updated?.headline ?? input.headline,
    location: updated?.location ?? input.location,
    yearsExperience: updated?.yearsExperience ?? input.yearsExperience,
  };
}
