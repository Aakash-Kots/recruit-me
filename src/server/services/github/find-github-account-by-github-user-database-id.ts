import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, githubAccount } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindGithubAccountByGithubUserDatabaseIdInput = {
  githubUserDatabaseId: string;
  database?: DbOrTransaction;
};

/** A stored GitHub identity together with who owns the profile behind it. */
type GithubAccountOwner = {
  githubAccountId: string;
  candidateProfileId: string;
  /** Null while the profile is imported and nobody has claimed it. */
  ownerUserId: string | null;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Keyed on GitHub's numeric id rather than the login, because logins can be
// renamed and the claim check has to survive that.
/** Find the GitHub account stored for a numeric GitHub user id, if any. */
export async function findGithubAccountByGithubUserDatabaseId(
  input: FindGithubAccountByGithubUserDatabaseIdInput,
): Promise<GithubAccountOwner | null> {
  const database = input.database ?? db;

  const [found] = await database
    .select({
      githubAccountId: githubAccount.id,
      candidateProfileId: candidateProfile.id,
      ownerUserId: candidateProfile.userId,
    })
    .from(githubAccount)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, githubAccount.candidateProfileId),
    )
    .where(eq(githubAccount.githubUserDatabaseId, input.githubUserDatabaseId))
    .limit(1);

  return found ?? null;
}
