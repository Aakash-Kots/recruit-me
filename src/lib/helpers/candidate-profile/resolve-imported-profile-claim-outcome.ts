import { ImportedProfileClaimOutcome } from "@/lib/enums/candidate-profile";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveImportedProfileClaimOutcomeInput = {
  signingInUserId: string;
  /** Null while the profile behind the stored GitHub identity is unclaimed. */
  existingAccountOwnerUserId: string | null;
  hasOwnProfileEvidence: boolean;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Only reached once a stored GitHub identity is known to exist; the caller
// handles its absence, which needs no facts to decide.
/** Decide what claiming should do for a GitHub identity we already hold. */
export function resolveImportedProfileClaimOutcome(
  input: ResolveImportedProfileClaimOutcomeInput,
): ImportedProfileClaimOutcome {
  if (input.existingAccountOwnerUserId === input.signingInUserId) {
    return ImportedProfileClaimOutcome.AlreadyOwned;
  }
  if (input.existingAccountOwnerUserId !== null) {
    return ImportedProfileClaimOutcome.OwnedByAnotherUser;
  }
  // Account linking reaches this hook too, so the signer-in may already hold a
  // real profile. Merging two populated profiles is not automatic.
  if (input.hasOwnProfileEvidence) {
    return ImportedProfileClaimOutcome.BlockedByExistingProfileData;
  }
  return ImportedProfileClaimOutcome.Claimed;
}
