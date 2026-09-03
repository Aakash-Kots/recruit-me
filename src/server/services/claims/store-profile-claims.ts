import { eq, inArray, sql } from "drizzle-orm";
import { ClaimVerifiability } from "@/lib/enums/claims";
import { ClaimSourceChangedError } from "@/lib/errors/claims";
import { NotFoundError } from "@/lib/errors/common";
import { ResumeSupersededError } from "@/lib/errors/resume";
import type { ResolvedClaim, StoredClaimCounts } from "@/lib/types/claims";
import { db, type DbOrTransaction } from "@/server/db/client";
import { toDistinctClaims } from "@/server/services/claims/helpers";
import {
  claimEvidence,
  profileClaim,
  resume,
  resumeExperience,
} from "@/server/db/schema";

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
  /** Stamped on every row, so the run's closing sweep can tell what it asserted. */
  extractionRunId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Assert one slice of a resume's claims, reusing the row for anything already
 * said. Nothing is deleted, so a replayed step and a sibling step writing at the
 * same time are both safe by construction rather than by scoping the damage.
 */
export async function storeProfileClaims(
  input: StoreProfileClaimsInput,
): Promise<StoredClaimCounts> {
  const database = input.database ?? db;

  // Postgres refuses to let one ON CONFLICT statement touch the same row twice,
  // and the hash no longer separates two roles asserting the same subject.
  const claims = toDistinctClaims(input.claims);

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

    // A re-parse re-inserts experiences with fresh ids, and the foreign key
    // rejects a row naming a dead one after every completion is already paid for.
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

    if (claims.length === 0) {
      return { claimCount: 0, droppedCount: input.droppedCount };
    }

    const stored = await transaction
      .insert(profileClaim)
      .values(
        claims.map((claim) => ({
          ...claim,
          candidateProfileId: input.candidateProfileId,
          resumeId: input.resumeId,
          extractionRunId: input.extractionRunId,
        })),
      )
      .onConflictDoUpdate({
        target: [profileClaim.candidateProfileId, profileClaim.contentHash],
        // Everything outside the hash, and nothing inside it. createdAt is left
        // alone too: it is what verdict staleness measures against, and touching
        // it would re-adjudicate every claim on every re-parse.
        set: {
          resumeId: sql`excluded.resume_id`,
          resumeExperienceId: sql`excluded.resume_experience_id`,
          verifiability: sql`excluded.verifiability`,
          statement: sql`excluded.statement`,
          subject: sql`excluded.subject`,
          sourceQuote: sql`excluded.source_quote`,
          extractionRunId: sql`excluded.extraction_run_id`,
        },
      })
      .returning({
        id: profileClaim.id,
        contentHash: profileClaim.contentHash,
      });

    // Row reuse newly makes it possible to keep a verdict you are no longer
    // eligible for, and listClaimsToVerify skips these, so nothing else corrects it.
    const unverifiableHashes = new Set(
      claims
        .filter(
          (claim) => claim.verifiability === ClaimVerifiability.NotVerifiable,
        )
        .map((claim) => claim.contentHash),
    );
    const staleVerdictClaimIds = stored
      .filter((claim) => unverifiableHashes.has(claim.contentHash))
      .map((claim) => claim.id);
    if (staleVerdictClaimIds.length > 0) {
      await transaction
        .delete(claimEvidence)
        .where(inArray(claimEvidence.profileClaimId, staleVerdictClaimIds));
    }

    return { claimCount: claims.length, droppedCount: input.droppedCount };
  });
}
