import { describe, expect, test } from "vitest";
import { ImportedProfileClaimOutcome } from "@/lib/enums/candidate-profile";
import { resolveImportedProfileClaimOutcome } from "@/lib/helpers/candidate-profile/resolve-imported-profile-claim-outcome";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SIGNING_IN_USER_ID = "user_signing_in";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveImportedProfileClaimOutcome", () => {
  test("re-ingests when the identity already belongs to this user", () => {
    expect(
      resolveImportedProfileClaimOutcome({
        signingInUserId: SIGNING_IN_USER_ID,
        existingAccountOwnerUserId: SIGNING_IN_USER_ID,
        hasOwnProfileEvidence: false,
      }),
    ).toBe(ImportedProfileClaimOutcome.AlreadyOwned);
  });

  test("refuses when another account already claims the identity", () => {
    expect(
      resolveImportedProfileClaimOutcome({
        signingInUserId: SIGNING_IN_USER_ID,
        existingAccountOwnerUserId: "user_someone_else",
        hasOwnProfileEvidence: false,
      }),
    ).toBe(ImportedProfileClaimOutcome.OwnedByAnotherUser);
  });

  test("claims an unclaimed profile when the signer-in holds only a shell", () => {
    expect(
      resolveImportedProfileClaimOutcome({
        signingInUserId: SIGNING_IN_USER_ID,
        existingAccountOwnerUserId: null,
        hasOwnProfileEvidence: false,
      }),
    ).toBe(ImportedProfileClaimOutcome.Claimed);
  });

  // Account linking reaches the same hook as signup, so this is the case that
  // stops an existing candidate's resume and leads being deleted.
  test("refuses when the signer-in's own profile already carries data", () => {
    expect(
      resolveImportedProfileClaimOutcome({
        signingInUserId: SIGNING_IN_USER_ID,
        existingAccountOwnerUserId: null,
        hasOwnProfileEvidence: true,
      }),
    ).toBe(ImportedProfileClaimOutcome.BlockedByExistingProfileData);
  });

  test("ownership is compared by id, not by both being absent", () => {
    expect(
      resolveImportedProfileClaimOutcome({
        signingInUserId: "",
        existingAccountOwnerUserId: null,
        hasOwnProfileEvidence: false,
      }),
    ).toBe(ImportedProfileClaimOutcome.Claimed);
  });
});
