import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// A discriminated target rather than two services: an imported profile's
// `user_id` is null, so keying on it would silently match no row.
type SyncCandidateProfileIdentityInput = {
  target: { userId: string } | { candidateProfileId: string };
  displayName: string;
  avatarUrl: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Matching no row is normal, not an error: a user whose provisioning hook failed
// has no profile yet, and a profile id can be purged mid-sync.
/** Copy a display identity onto the profile recruiter-facing reads use. */
export async function syncCandidateProfileIdentity(
  input: SyncCandidateProfileIdentityInput,
): Promise<void> {
  const database = input.database ?? db;

  await database
    .update(candidateProfile)
    .set({ displayName: input.displayName, avatarUrl: input.avatarUrl })
    .where(
      "userId" in input.target
        ? eq(candidateProfile.userId, input.target.userId)
        : eq(candidateProfile.id, input.target.candidateProfileId),
    );
}
