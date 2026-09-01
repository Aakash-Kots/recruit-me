import { and, eq, ne } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import { ResumeSupersededError } from "@/lib/errors/resume";
import { db, type DbOrTransaction } from "@/server/db/client";
import { profileClaim, resume } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClearSupersededClaimsInput = {
  candidateProfileId: string;
  resumeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Drop claims belonging to any other resume for this candidate. Runs before
 * extraction rather than after, so a concurrent reader sees the new claim set
 * growing rather than the old set beside a half-written new one.
 */
export async function clearSupersededClaims(
  input: ClearSupersededClaimsInput,
): Promise<void> {
  const database = input.database ?? db;

  await database.transaction(async (transaction) => {
    const [current] = await transaction
      .select({ isActive: resume.isActive })
      .from(resume)
      .where(eq(resume.id, input.resumeId))
      .limit(1);
    if (!current) throw new NotFoundError(`No resume ${input.resumeId}`);

    // Checked inside the transaction: a newer upload flips this the moment its
    // own parse persists, and extracting from a dead resume writes stale claims.
    if (!current.isActive) {
      throw new ResumeSupersededError(
        `Resume ${input.resumeId} is no longer the candidate's active resume`,
      );
    }

    await transaction
      .delete(profileClaim)
      .where(
        and(
          eq(profileClaim.candidateProfileId, input.candidateProfileId),
          ne(profileClaim.resumeId, input.resumeId),
        ),
      );
  });
}
