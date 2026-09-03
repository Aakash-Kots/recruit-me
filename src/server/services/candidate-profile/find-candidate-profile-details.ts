import { eq } from "drizzle-orm";
import type { CandidateProfileDetails } from "@/lib/types/candidate-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindCandidateProfileDetailsInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A user with no profile row yet reads as all-null, which is what the columns
// default to anyway — so the profile page renders without provisioning anything.
/** Read the candidate's hand-entered headline, location, and experience. */
export async function findCandidateProfileDetails(
  input: FindCandidateProfileDetailsInput,
): Promise<CandidateProfileDetails> {
  const database = input.database ?? db;

  const [profile] = await database
    .select({
      headline: candidateProfile.headline,
      location: candidateProfile.location,
      yearsExperience: candidateProfile.yearsExperience,
    })
    .from(candidateProfile)
    .where(eq(candidateProfile.userId, input.userId))
    .limit(1);

  return {
    headline: profile?.headline ?? null,
    location: profile?.location ?? null,
    yearsExperience: profile?.yearsExperience ?? null,
  };
}
