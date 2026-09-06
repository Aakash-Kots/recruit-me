import { GithubConnectOutcome } from "@/lib/enums/github-app";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Null rather than a fallback outcome: an absent or invented parameter means
// nobody just came back from GitHub, so the banner should not render at all.
/** Read the `?github=` parameter as the enum, or null when it says nothing. */
export function toGithubConnectOutcome(
  value: string | null | undefined,
): GithubConnectOutcome | null {
  return (
    Object.values(GithubConnectOutcome).find((entry) => entry === value) ?? null
  );
}
