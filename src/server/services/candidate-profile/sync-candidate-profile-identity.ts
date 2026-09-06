import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SyncCandidateProfileIdentityInput = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Matching no row is normal, not an error: imported profiles have no user, and
// a user whose provisioning hook failed has no profile yet.
/** Copy a user's display identity onto the profile recruiter-facing reads use. */
export async function syncCandidateProfileIdentity(
  input: SyncCandidateProfileIdentityInput,
): Promise<void> {
  const database = input.database ?? db;

  await database
    .update(candidateProfile)
    .set({ displayName: input.displayName, avatarUrl: input.avatarUrl })
    .where(eq(candidateProfile.userId, input.userId));
}
