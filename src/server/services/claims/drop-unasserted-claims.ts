import { and, eq, ne } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import { ResumeSupersededError } from "@/lib/errors/resume";
import { db, type DbOrTransaction } from "@/server/db/client";
import { profileClaim, resume } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DropUnassertedClaimsInput = {
  candidateProfileId: string;
  resumeId: string;
  extractionRunId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Delete every claim the finished pass did not assert, whichever resume wrote it.
 * One sweep covers a superseded resume, a deleted bullet, and a reworded claim.
 */
export async function dropUnassertedClaims(
  input: DropUnassertedClaimsInput,
): Promise<number> {
  const database = input.database ?? db;

  return database.transaction(async (transaction) => {
    const [current] = await transaction
      .select({ isActive: resume.isActive })
      .from(resume)
      .where(eq(resume.id, input.resumeId))
      .limit(1);
    if (!current) throw new NotFoundError(`No resume ${input.resumeId}`);

    // Checked inside the transaction that deletes: a newer upload flips this the
    // moment its parse persists, and sweeping then erases the newer claim set.
    if (!current.isActive) {
      throw new ResumeSupersededError(
        `Resume ${input.resumeId} is no longer the candidate's active resume`,
      );
    }

    const dropped = await transaction
      .delete(profileClaim)
      .where(
        and(
          eq(profileClaim.candidateProfileId, input.candidateProfileId),
          ne(profileClaim.extractionRunId, input.extractionRunId),
        ),
      )
      .returning({ id: profileClaim.id });

    return dropped.length;
  });
}
