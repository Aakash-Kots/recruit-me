import { GithubCommitExclusionReason } from "@/lib/enums/github";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Narrowed by lookup rather than cast, so a pgEnum that gains a value surfaces
// as a miss instead of a string masquerading as the TS enum. A miss counts the
// commit, which errs toward the candidate rather than discarding their work.
/** Read a stored exclusion reason back as the enum, or nothing when absent. */
export function toCommitExclusionReason(
  value: string | null,
): GithubCommitExclusionReason | null {
  if (value === null) return null;
  return (
    Object.values(GithubCommitExclusionReason).find(
      (entry) => entry === value,
    ) ?? null
  );
}
