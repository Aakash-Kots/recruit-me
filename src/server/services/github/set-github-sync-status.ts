import { and, eq } from "drizzle-orm";
import { GithubSyncStatus } from "@/lib/enums/github";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubAccount } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetGithubSyncStatusInput = {
  candidateProfileId: string;
  status: GithubSyncStatus;
  lastSyncError?: string | null;
  /** Guards the transition; the update is a no-op if the row moved on. */
  expectedCurrentStatus?: GithubSyncStatus;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// expectedCurrentStatus exists because the failure handler runs as its own
// Inngest function: without the guard, a send that exhausts retries after the
// sync already completed would downgrade a good sync to failed.
/** Move an account's sync status, optionally only from an expected prior status. */
export async function setGithubSyncStatus(
  input: SetGithubSyncStatusInput,
): Promise<boolean> {
  const database = input.database ?? db;

  const updated = await database
    .update(githubAccount)
    .set({
      syncStatus: input.status,
      lastSyncError: input.lastSyncError ?? null,
      ...(input.status === GithubSyncStatus.Synced
        ? { lastSyncedAt: new Date() }
        : {}),
    })
    .where(
      and(
        eq(githubAccount.candidateProfileId, input.candidateProfileId),
        ...(input.expectedCurrentStatus === undefined
          ? []
          : [eq(githubAccount.syncStatus, input.expectedCurrentStatus)]),
      ),
    )
    .returning({ id: githubAccount.id });

  return updated.length > 0;
}
