import { and, eq } from "drizzle-orm";
import { AuthProviderId } from "@/lib/enums/auth";
import { GithubAccountNotLinkedError } from "@/lib/errors/github";
import { db, type DbOrTransaction } from "@/server/db/client";
import { account, candidateProfile } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindGithubAccountTokenInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

type GithubAccountToken = {
  accessToken: string;
  /** GitHub's numeric user id, as Better Auth stored it at link time. */
  providerAccountId: string;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Resolved from the profile rather than passed in, so an ingestion run can be
// replayed from the Inngest dashboard with nothing but a candidate profile id.
/** Read the candidate's GitHub OAuth token, throwing when none is usable. */
export async function findGithubAccountToken(
  input: FindGithubAccountTokenInput,
): Promise<GithubAccountToken> {
  const database = input.database ?? db;

  const [linked] = await database
    .select({
      accessToken: account.accessToken,
      providerAccountId: account.accountId,
    })
    .from(account)
    .innerJoin(candidateProfile, eq(candidateProfile.userId, account.userId))
    .where(
      and(
        eq(candidateProfile.id, input.candidateProfileId),
        eq(account.providerId, AuthProviderId.Github),
      ),
    )
    .limit(1);

  if (!linked) {
    throw new GithubAccountNotLinkedError(
      `Candidate profile ${input.candidateProfileId} has no linked GitHub account`,
    );
  }
  // Better Auth leaves this null if the token was revoked and the row never relinked.
  if (!linked.accessToken) {
    throw new GithubAccountNotLinkedError(
      `The GitHub account linked to candidate profile ${input.candidateProfileId} stores no access token`,
    );
  }

  return {
    accessToken: linked.accessToken,
    providerAccountId: linked.providerAccountId,
  };
}
