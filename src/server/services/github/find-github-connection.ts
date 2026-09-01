import { and, desc, eq } from "drizzle-orm";
import { AuthProviderId } from "@/lib/enums/auth";
import { GithubLinkState, GithubSyncStatus } from "@/lib/enums/github";
import type { GithubConnection } from "@/lib/types/github";
import { db, type DbOrTransaction } from "@/server/db/client";
import { account, candidateProfile, githubAccount } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindGithubConnectionInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Driven from `account` rather than `github_account`: the account row is the
// only authority on "linked", and github_account is written later by the
// ingestion workflow, so an inner join would read a fresh link as no link.
/** Read whether a user has GitHub connected, and how far its ingestion got. */
export async function findGithubConnection(
  input: FindGithubConnectionInput,
): Promise<GithubConnection> {
  const database = input.database ?? db;

  const [linked] = await database
    .select({
      login: githubAccount.login,
      syncStatus: githubAccount.syncStatus,
      syncStartedAt: githubAccount.syncStartedAt,
      lastSyncedAt: githubAccount.lastSyncedAt,
    })
    .from(account)
    // Left, not inner: the signup hook swallows provisioning failures by design,
    // so a profile-less user must still read as linked.
    .leftJoin(candidateProfile, eq(candidateProfile.userId, account.userId))
    .leftJoin(
      githubAccount,
      eq(githubAccount.candidateProfileId, candidateProfile.id),
    )
    .where(
      and(
        eq(account.userId, input.userId),
        eq(account.providerId, AuthProviderId.Github),
      ),
    )
    // Better Auth does not constrain (userId, providerId) to one row, so prefer
    // the most recent link rather than whichever the planner happens to return.
    .orderBy(desc(account.createdAt))
    .limit(1);

  if (!linked) return { state: GithubLinkState.NotLinked };

  return {
    state: GithubLinkState.Linked,
    login: linked.login,
    // Narrowed by lookup rather than cast, so a pgEnum that gains a value here
    // surfaces as null instead of a string masquerading as the TS enum.
    syncStatus:
      Object.values(GithubSyncStatus).find(
        (status) => status === linked.syncStatus,
      ) ?? null,
    syncStartedAt: linked.syncStartedAt,
    lastSyncedAt: linked.lastSyncedAt,
  };
}
