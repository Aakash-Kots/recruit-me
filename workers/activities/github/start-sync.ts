import { GithubGraphqlError } from "@/lib/errors/github";
import { toCandidateDisplayIdentity } from "@/lib/helpers/github/to-candidate-display-identity";
import type {
  CandidateDisplayIdentity,
  GithubIdentityNode,
  IngestionSource,
} from "@/lib/types/github";
import { db } from "@/server/db/client";
import { githubGraphqlRequest } from "@/server/github/graphql-client";
import { syncCandidateProfileIdentity } from "@/server/services/candidate-profile/sync-candidate-profile-identity";
import { readPublicGithubIdentity } from "@/server/services/github/read-public-github-identity";
import { resolveIngestionToken } from "@/server/services/github/resolve-ingestion-token";
import { upsertGithubAccount } from "@/server/services/github/upsert-github-account";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartSyncActivityInput = {
  source: IngestionSource;
};

// The access token is deliberately absent: step output is checkpointed into
// Inngest run state, and a token there would be readable from the dashboard.
type StartSyncActivityResult = {
  githubAccountId: string;
  viewerNodeId: string;
  viewerDatabaseId: string;
  login: string;
};

type ResolvedIdentity = {
  node: GithubIdentityNode;
  /** Null on the linked branch, where the viewer query cannot select it. */
  display: CandidateDisplayIdentity | null;
};

type ViewerResponse = {
  viewer: GithubIdentityNode;
};

type ResolveIdentityInput = {
  login: string | null;
  accessToken: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VIEWER_QUERY = `query IngestViewer {
  rateLimit { cost remaining resetAt nodeCount }
  viewer { id databaseId login }
}`;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function resolveIdentity(
  input: ResolveIdentityInput,
): Promise<ResolvedIdentity> {
  if (input.login !== null) {
    const node = await readPublicGithubIdentity({
      login: input.login,
      accessToken: input.accessToken,
    });
    // Absent here rather than at load time means the login was renamed or the
    // account deleted between the two reads. Permanent either way.
    if (node === null) {
      throw new GithubGraphqlError(
        `GitHub has no user named ${input.login}; it was renamed or the account is gone`,
      );
    }
    return { node, display: toCandidateDisplayIdentity(node) };
  }

  return readViewerIdentity(input.accessToken);
}

async function readViewerIdentity(
  accessToken: string,
): Promise<ResolvedIdentity> {
  const { data } = await githubGraphqlRequest<ViewerResponse>({
    query: VIEWER_QUERY,
    variables: {},
    accessToken,
  });

  return { node: data.viewer, display: null };
}

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Validate the token, resolve the candidate's GitHub identity, and open a sync. */
export async function executeStartSyncActivity(
  input: StartSyncActivityInput,
): Promise<StartSyncActivityResult> {
  try {
    const { candidateProfileId, login } = input.source;
    const token = await resolveIngestionToken({ source: input.source });

    const identity = await resolveIdentity({
      login,
      accessToken: token.accessToken,
    });

    const { databaseId } = identity.node;
    if (databaseId === null) {
      throw new GithubGraphqlError(
        "GitHub returned an account with no databaseId, so commits cannot be attributed",
      );
    }

    // One transaction: a profile linked to a GitHub account but left without the
    // display identity that account supplied renders as an unnamed candidate.
    const account = await db.transaction(async (transaction) => {
      const upserted = await upsertGithubAccount({
        candidateProfileId,
        githubUserNodeId: identity.node.id,
        githubUserDatabaseId: String(databaseId),
        login: identity.node.login,
        database: transaction,
      });

      // Public branch only: a linked candidate's copy is kept current from
      // `user.name` by the auth hook, and writing GitHub's here would fight it.
      if (identity.display !== null) {
        await syncCandidateProfileIdentity({
          target: { candidateProfileId },
          displayName: identity.display.displayName,
          avatarUrl: identity.display.avatarUrl,
          database: transaction,
        });
      }
      return upserted;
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
