import { GithubSyncStatus } from "@/lib/enums/github";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Narrowed by lookup rather than cast, so a pgEnum that gains a value without a
// matching TS member surfaces as null instead of masquerading as the enum.
/** Read a stored sync status back as the enum, or null when it is unrecognised. */
export function toGithubSyncStatus(
  value: string | null,
): GithubSyncStatus | null {
  return (
    Object.values(GithubSyncStatus).find((status) => status === value) ?? null
  );
}
