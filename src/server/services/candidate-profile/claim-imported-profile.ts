import { eq } from "drizzle-orm";
import { ImportedProfileClaimOutcome } from "@/lib/enums/candidate-profile";
import { resolveImportedProfileClaimOutcome } from "@/lib/helpers/candidate-profile/resolve-imported-profile-claim-outcome";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, githubAccount, lead, resume } from "@/server/db/schema";
import { findGithubAccountByGithubUserDatabaseId } from "@/server/services/github/find-github-account-by-github-user-database-id";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimImportedProfileInput = {
  userId: string;
  githubUserDatabaseId: string;
  database?: DbOrTransaction;
};

type ClaimImportedProfileResult = {
  outcome: ImportedProfileClaimOutcome;
  /** Null when nothing was claimed and no profile is implicated. */
  candidateProfileId: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The related rows cover profile_claim and profile_chunk transitively, but not
// the profile's own columns: someone can fill in a headline and tick searchable
// without ever uploading a resume, and deleting that is silent data loss.
async function hasCandidateProfileEvidence(
  candidateProfileId: string,
  transaction: DbOrTransaction,
): Promise<boolean> {
  const [[ownedResume], [ownedAccount], [ownedLead], [ownDetails]] =
    await Promise.all([
    transaction
      .select({ id: resume.id })
      .from(resume)
      .where(eq(resume.candidateProfileId, candidateProfileId))
      .limit(1),
    transaction
      .select({ id: githubAccount.id })
      .from(githubAccount)
      .where(eq(githubAccount.candidateProfileId, candidateProfileId))
      .limit(1),
    transaction
      .select({ id: lead.id })
      .from(lead)
      .where(eq(lead.candidateProfileId, candidateProfileId))
      .limit(1),
    transaction
      .select({
        headline: candidateProfile.headline,
        location: candidateProfile.location,
        yearsExperience: candidateProfile.yearsExperience,
        isSearchable: candidateProfile.isSearchable,
      })
      .from(candidateProfile)
      .where(eq(candidateProfile.id, candidateProfileId))
      .limit(1),
  ]);

  const hasOwnDetails =
    ownDetails !== undefined &&
    (ownDetails.headline !== null ||
      ownDetails.location !== null ||
      ownDetails.yearsExperience !== null ||
      ownDetails.isSearchable);

  return Boolean(ownedResume ?? ownedAccount ?? ownedLead) || hasOwnDetails;
}

async function runClaim(
  input: ClaimImportedProfileInput,
  transaction: DbOrTransaction,
): Promise<ClaimImportedProfileResult> {
  const existing = await findGithubAccountByGithubUserDatabaseId({
    githubUserDatabaseId: input.githubUserDatabaseId,
    database: transaction,
  });
  if (!existing) {
    return {
      outcome: ImportedProfileClaimOutcome.NoImportedProfile,
      candidateProfileId: null,
    };
  }

  const [ownProfile] = await transaction
    .select({ id: candidateProfile.id })
    .from(candidateProfile)
    .where(eq(candidateProfile.userId, input.userId))
    .limit(1);

  // Only worth asking when a claim is actually on the table; a re-sign-in must
  // not pay for three existence checks.
  const hasOwnProfileEvidence =
    ownProfile && existing.ownerUserId === null
      ? await hasCandidateProfileEvidence(ownProfile.id, transaction)
      : false;

  const outcome = resolveImportedProfileClaimOutcome({
    signingInUserId: input.userId,
    existingAccountOwnerUserId: existing.ownerUserId,
    hasOwnProfileEvidence,
  });

  if (outcome !== ImportedProfileClaimOutcome.Claimed) {
    return { outcome, candidateProfileId: existing.candidateProfileId };
  }

  // Delete before the attach, never after: candidate_profile.user_id is a
  // non-deferrable UNIQUE, so attaching first collides with the orphan.
  if (ownProfile) {
    await transaction
      .delete(candidateProfile)
      .where(eq(candidateProfile.id, ownProfile.id));
  }

  // `origin` is deliberately untouched: how a profile arrived is durable.
  await transaction
    .update(candidateProfile)
    .set({ userId: input.userId })
    .where(eq(candidateProfile.id, existing.candidateProfileId));

  return { outcome, candidateProfileId: existing.candidateProfileId };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Attach a signing-in user to the imported profile holding their GitHub identity. */
export async function claimImportedProfile(
  input: ClaimImportedProfileInput,
): Promise<ClaimImportedProfileResult> {
  if (input.database) return runClaim(input, input.database);

  return db.transaction((transaction) => runClaim(input, transaction));
}
