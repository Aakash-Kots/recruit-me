import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile } from "@/server/db/schema";
import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetProfileSearchabilityInput = {
  userId: string;
  isSearchable: boolean;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The only writer of the column every retrieval query filters on, so opting out
// removes someone from search immediately rather than at the next index build.
// Provisions the profile first, because opting in is often the earliest thing a
// user does and a missing row is not their mistake to see.
/** Set whether the user's profile may appear in recruiter search. */
export async function setProfileSearchability(
  input: SetProfileSearchabilityInput,
): Promise<boolean> {
  const database = input.database ?? db;
  const profile = await ensureCandidateProfile({
    userId: input.userId,
    database,
  });

  const [updated] = await database
    .update(candidateProfile)
    .set({ isSearchable: input.isSearchable })
    .where(eq(candidateProfile.id, profile.id))
    .returning({ isSearchable: candidateProfile.isSearchable });

  return updated?.isSearchable ?? input.isSearchable;
}
