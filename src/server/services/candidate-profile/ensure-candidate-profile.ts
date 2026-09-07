import { eq } from "drizzle-orm";
import { CandidateProfileProvisioningError } from "@/lib/errors/candidate-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, user } from "@/server/db/schema";
import type { CandidateProfile } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnsureCandidateProfileInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Display identity is copied from `user` here because reads come off the
// profile, not a join, and every caller has only a userId to offer.
/** Return the user's candidate profile, creating the default row if absent. */
export async function ensureCandidateProfile(
  input: EnsureCandidateProfileInput,
): Promise<CandidateProfile> {
  const database = input.database ?? db;

  // Select first so the steady-state path costs one query; only a missing
  // profile pays for the identity read, the insert and the race re-read below.
  const [existing] = await database
    .select()
    .from(candidateProfile)
    .where(eq(candidateProfile.userId, input.userId))
    .limit(1);
  if (existing) return existing;

  const [owner] = await database
    .select({ name: user.name, image: user.image })
    .from(user)
    .where(eq(user.id, input.userId))
    .limit(1);
  if (!owner) {
    throw new CandidateProfileProvisioningError(
      `Cannot provision a candidate profile for unknown user ${input.userId}`,
    );
  }

  const [created] = await database
    .insert(candidateProfile)
    .values({
      userId: input.userId,
      displayName: owner.name,
      avatarUrl: owner.image,
    })
    .onConflictDoNothing({ target: candidateProfile.userId })
    .returning();
  if (created) return created;

  // No row returned means a concurrent insert won; read the winner.
  const [raced] = await database
    .select()
    .from(candidateProfile)
    .where(eq(candidateProfile.userId, input.userId))
    .limit(1);
  if (!raced) {
    throw new CandidateProfileProvisioningError(
      `Could not create or find a candidate profile for user ${input.userId}`,
    );
  }
  return raced;
}
