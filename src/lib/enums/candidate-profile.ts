// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** How a candidate profile came to exist; never changes, including after claiming. */
export enum CandidateProfileOrigin {
  SelfRegistered = "self_registered",
  Imported = "imported",
}

// Decided at sign-in and acted on immediately, never stored, so unlike the enum
// above this one has no matching pgEnum.
/** What the claim check decided for one GitHub account link. */
export enum ImportedProfileClaimOutcome {
  /** No github_account holds this GitHub id, so the ordinary signup path applies. */
  NoImportedProfile = "no_imported_profile",
  Claimed = "claimed",
  AlreadyOwned = "already_owned",
  /** Two accounts claim one GitHub identity. */
  OwnedByAnotherUser = "owned_by_another_user",
  /** The signer-in already holds a profile carrying real data; merging is not automatic. */
  BlockedByExistingProfileData = "blocked_by_existing_profile_data",
}
