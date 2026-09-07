import { GithubGraphqlError } from "@/lib/errors/github";
import type { GithubPublicIdentityNode } from "@/lib/types/github";
import { githubGraphqlRequest } from "@/server/github/graphql-client";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadPublicGithubIdentityInput = {
  login: string;
  accessToken: string;
};

type PublicIdentityResponse = {
  user: GithubPublicIdentityNode | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// `name` and `avatarUrl` are selectable here but not on `viewer`, so this is the
// only query that can supply a profile's display identity.
const PUBLIC_IDENTITY_QUERY = `query IngestPublicIdentity($login: String!) {
  rateLimit { cost remaining resetAt nodeCount }
  user(login: $login) { id databaseId login name avatarUrl }
}`;

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Null rather than a throw: whether an absent login is fatal or worth reporting
// and continuing is the caller's call.
/** Read a public GitHub account by login, or null when no such account exists. */
export async function readPublicGithubIdentity(
  input: ReadPublicGithubIdentityInput,
): Promise<GithubPublicIdentityNode | null> {
  const { data } = await githubGraphqlRequest<PublicIdentityResponse>({
    query: PUBLIC_IDENTITY_QUERY,
    variables: { login: input.login },
    accessToken: input.accessToken,
  });

  if (data.user === null) return null;

  // Commits are attributed by numeric id, so an account without one cannot be
  // ingested at all.
  if (data.user.databaseId === null) {
    throw new GithubGraphqlError(
      `GitHub returned no databaseId for ${input.login}, so commits cannot be attributed`,
    );
  }
  return data.user;
}
