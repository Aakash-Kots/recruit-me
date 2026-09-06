import { PullRequestState } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToPullRequestStateInput = {
  /** GitHub's own `state`, which is only ever `open` or `closed`. */
  state: string;
  mergedAt: Date | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// GitHub reports a merged pull request as `closed`, so merged has to be derived
// from the merge timestamp or every merge reads as an abandonment.
/** Derive the stored state of a pull request from GitHub's state and merge time. */
export function toPullRequestState({
  state,
  mergedAt,
}: ToPullRequestStateInput): PullRequestState {
  if (mergedAt !== null) return PullRequestState.Merged;
  return state.toLowerCase() === "closed"
    ? PullRequestState.Closed
    : PullRequestState.Open;
}

/** Read a stored pull request state back as the enum, defaulting to open. */
export function toStoredPullRequestState(value: string): PullRequestState {
  return (
    Object.values(PullRequestState).find((entry) => entry === value) ??
    PullRequestState.Open
  );
}
