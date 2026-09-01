import type { GithubSyncStatus } from "@/lib/enums/github";
import { setGithubSyncStatus } from "@/server/services/github/set-github-sync-status";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkSyncStatusActivityInput = {
  candidateProfileId: string;
  status: GithubSyncStatus;
  lastSyncError?: string | null;
  expectedCurrentStatus?: GithubSyncStatus;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Move an account's sync status, reporting whether the guarded transition applied. */
export async function executeMarkSyncStatusActivity(
  input: MarkSyncStatusActivityInput,
): Promise<boolean> {
  try {
    return await setGithubSyncStatus(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
