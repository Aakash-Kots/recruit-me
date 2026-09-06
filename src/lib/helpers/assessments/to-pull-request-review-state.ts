import { PullRequestReviewState } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The webhook sends `approved` and the REST list sends `APPROVED`, so the case
// is normalized before the lookup rather than at each call site. `pending` is a
// review nobody has submitted, which is not a state worth storing.
/** Read GitHub's review state as the enum, or null when it is not one we store. */
export function toPullRequestReviewState(
  value: string,
): PullRequestReviewState | null {
  const normalized = value.toLowerCase();
  return (
    Object.values(PullRequestReviewState).find(
      (entry) => entry === normalized,
    ) ?? null
  );
}

/** Read a stored review state back as the enum, defaulting to commented. */
export function toStoredPullRequestReviewState(
  value: string,
): PullRequestReviewState {
  return (
    Object.values(PullRequestReviewState).find((entry) => entry === value) ??
    PullRequestReviewState.Commented
  );
}
