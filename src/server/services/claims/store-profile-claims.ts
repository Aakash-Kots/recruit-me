import { and, eq, inArray, isNull } from "drizzle-orm";
import { ClaimSourceChangedError } from "@/lib/errors/claims";
import { NotFoundError } from "@/lib/errors/common";
import { ResumeSupersededError } from "@/lib/errors/resume";
import type { ResolvedClaim, StoredClaimCounts } from "@/lib/types/claims";
import { db, type DbOrTransaction } from "@/server/db/client";
import { profileClaim, resume, resumeExperience } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreProfileClaimsInput = {
  candidateProfileId: string;
  resumeId: string;
  /** Null scopes the write to the skills section, which has no experience. */
  experienceIds: string[] | null;
  claims: ResolvedClaim[];
  droppedCount: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Replace the claims for one slice of a resume. The delete is scoped to the same
 * slice the insert writes, which is what makes a replayed step idempotent
 * instead of letting it erase a sibling step's output.
 */
export async function storeProfileClaims(
  input: StoreProfileClaimsInput,
): Promise<StoredClaimCounts> {
  const database = input.database ?? db;

  return database.transaction(async (transaction) => {
    const [current] = await transaction
      .select({ isActive: resume.isActive })
      .from(resume)
      .where(eq(resume.id, input.resumeId))
      .limit(1);
    if (!current) throw new NotFoundError(`No resume ${input.resumeId}`);
    if (!current.isActive) {
      throw new ResumeSupersededError(
        `Resume ${input.resumeId} is no longer the candidate's active resume`,
      );
    }

    // A re-parse re-inserts experiences with fresh ids, so without this the
    // insert fails on a foreign key after every completion is already paid for.
    if (input.experienceIds !== null) {
      const live = await transaction
        .select({ id: resumeExperience.id })
        .from(resumeExperience)
        .where(inArray(resumeExperience.id, input.experienceIds));
      if (live.length !== input.experienceIds.length) {
        throw new ClaimSourceChangedError(
          `Experiences for resume ${input.resumeId} changed during extraction`,
        );
      }
    }

    await transaction
      .delete(profileClaim)
      .where(
        and(
          eq(profileClaim.resumeId, input.resumeId),
          input.experienceIds === null
            ? isNull(profileClaim.resumeExperienceId)
            : inArray(
                profileClaim.resumeExperienceId,
                input.experienceIds,
              ),
        ),
      );

    if (input.claims.length > 0) {
      await transaction.insert(profileClaim).values(
        input.claims.map((claim) => ({
          ...claim,
          candidateProfileId: input.candidateProfileId,
          resumeId: input.resumeId,
        })),
      );
    }

    return {
      claimCount: input.claims.length,
      droppedCount: input.droppedCount,
    };
  });
}
