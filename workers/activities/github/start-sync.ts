import { GithubGraphqlError } from "@/lib/errors/github";
import { githubGraphqlRequest } from "@/server/github/graphql-client";
import { findGithubAccountToken } from "@/server/services/github/find-github-account-token";
import { upsertGithubAccount } from "@/server/services/github/upsert-github-account";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartSyncActivityInput = {
  candidateProfileId: string;
};

// The access token is deliberately absent: step output is checkpointed into
// Inngest run state, and a token there would be readable from the dashboard.
type StartSyncActivityResult = {
  githubAccountId: string;
  viewerNodeId: string;
  viewerDatabaseId: string;
  login: string;
};

type ViewerResponse = {
  viewer: {
    id: string;
    databaseId: number | null;
    login: string;
  };
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VIEWER_QUERY = `query IngestViewer {
  rateLimit { cost remaining resetAt nodeCount }
  viewer { id databaseId login }
}`;

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Validate the token, resolve the candidate's GitHub identity, and open a sync. */
export async function executeStartSyncActivity(
  input: StartSyncActivityInput,
): Promise<StartSyncActivityResult> {
  try {
    const token = await findGithubAccountToken({
      candidateProfileId: input.candidateProfileId,
    });

    const { data } = await githubGraphqlRequest<ViewerResponse>({
      query: VIEWER_QUERY,
      variables: {},
      accessToken: token.accessToken,
    });

    if (data.viewer.databaseId === null) {
      throw new GithubGraphqlError(
        "GitHub returned a viewer with no databaseId, so commits cannot be attributed",
      );
    }

    const account = await upsertGithubAccount({
      candidateProfileId: input.candidateProfileId,
      githubUserNodeId: data.viewer.id,
      githubUserDatabaseId: String(data.viewer.databaseId),
      login: data.viewer.login,
    });

    return {
      githubAccountId: account.id,
      viewerNodeId: account.githubUserNodeId,
      viewerDatabaseId: account.githubUserDatabaseId,
      login: account.login,
    };
  } catch (error) {
    throw toInngestError(error);
  }
}
