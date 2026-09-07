import {
  GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT,
  GITHUB_REPOSITORY_LANGUAGE_LIMIT,
  GITHUB_REPOSITORY_PAGE_LIMIT,
  GITHUB_REPOSITORY_PAGE_SIZE,
} from "@/lib/constants/github";
import { toIngestedRepository } from "@/lib/helpers/github/to-ingested-repository";
import type {
  GithubRepositoryNode,
  IngestedRepository,
  IngestionSource,
  RepositoryCommitSyncTarget,
} from "@/lib/types/github";
import { GithubGraphqlError } from "@/lib/errors/github";
import { githubGraphqlRequest } from "@/server/github/graphql-client";
import { resolveIngestionToken } from "@/server/services/github/resolve-ingestion-token";
import { listRepositoriesForCommitSync } from "@/server/services/github/list-repositories-for-commit-sync";
import { upsertGithubRepositories } from "@/server/services/github/upsert-github-repositories";
import { assertRateLimitHeadroom } from "./assert-rate-limit-headroom";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SyncRepositoriesActivityInput = {
  source: IngestionSource;
  githubAccountId: string;
};

type SyncRepositoriesActivityResult = {
  repositoryCount: number;
  /** True when GitHub still had pages left, so the profile under-reports. */
  wasTruncated: boolean;
  /** Private repositories dropped; above zero means a mis-scoped import token. */
  privateSkippedCount: number;
  targets: RepositoryCommitSyncTarget[];
  /**
   * ISO instant the `pushedAt` values below were read at, which is what the
   * commit watermark advances to. Taken before the listing rather than after it,
   * so a push landing mid-listing still compares as newer.
   */
  observedAt: string;
};

type RepositoryConnection = {
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: (GithubRepositoryNode | null)[];
};

type RepositoriesResponse = {
  viewer: { repositories: RepositoryConnection };
};

type PublicRepositoriesResponse = {
  user: { repositories: RepositoryConnection } | null;
};

type ReadRepositoryPageInput = {
  accessToken: string;
  login: string | null;
  cursor: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// ORGANIZATION_MEMBER and COLLABORATOR are included because a professional's real
// work usually is not in repositories they personally own.
const REPOSITORY_CONNECTION_ARGS = `first: $pageSize
      after: $cursor
      ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
      orderBy: { field: PUSHED_AT, direction: DESC }`;

// Shared by both queries below: a field added to one and forgotten in the other
// would silently desync public ingestion from linked ingestion.
const REPOSITORY_CONNECTION_SELECTION = `pageInfo { hasNextPage endCursor }
      nodes {
        databaseId
        name
        owner { login }
        description
        isFork
        isPrivate
        isArchived
        stargazerCount
        pushedAt
        primaryLanguage { name }
        repositoryTopics(first: 20) { nodes { topic { name } } }
        languages(first: $languageLimit, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name } }
        }
      }`;

// The two root shapes stay side by side as whole constants rather than being
// assembled from a variable, so neither can be produced by accident.
const REPOSITORIES_QUERY = `query IngestRepositories($pageSize: Int!, $cursor: String, $languageLimit: Int!) {
  rateLimit { cost remaining resetAt nodeCount }
  viewer {
    repositories(
      ${REPOSITORY_CONNECTION_ARGS}
    ) {
      ${REPOSITORY_CONNECTION_SELECTION}
    }
  }
}`;

const PUBLIC_REPOSITORIES_QUERY = `query IngestPublicRepositories($login: String!, $pageSize: Int!, $cursor: String, $languageLimit: Int!) {
  rateLimit { cost remaining resetAt nodeCount }
  user(login: $login) {
    repositories(
      ${REPOSITORY_CONNECTION_ARGS}
    ) {
      ${REPOSITORY_CONNECTION_SELECTION}
    }
  }
}`;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function readRepositoryPage(
  input: ReadRepositoryPageInput,
): Promise<RepositoryConnection> {
  const variables = {
    pageSize: GITHUB_REPOSITORY_PAGE_SIZE,
    cursor: input.cursor,
    languageLimit: GITHUB_REPOSITORY_LANGUAGE_LIMIT,
  };

  if (input.login === null) {
    const result = await githubGraphqlRequest<RepositoriesResponse>({
      query: REPOSITORIES_QUERY,
      variables,
      accessToken: input.accessToken,
    });
    assertRateLimitHeadroom(result.rateLimit);
    return result.data.viewer.repositories;
  }

  const result = await githubGraphqlRequest<PublicRepositoriesResponse>({
    query: PUBLIC_REPOSITORIES_QUERY,
    variables: { ...variables, login: input.login },
    accessToken: input.accessToken,
  });
  assertRateLimitHeadroom(result.rateLimit);

  // A login that vanished between the identity read and this one. Permanent,
  // and the client returns it as a null user rather than raising.
  if (result.data.user === null) {
    throw new GithubGraphqlError(
      `GitHub has no user named ${input.login}; the login was renamed or the account is gone`,
    );
  }
  return result.data.user.repositories;
}

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Store metadata and languages for every repository, then pick which need commits. */
export async function executeSyncRepositoriesActivity(
  input: SyncRepositoriesActivityInput,
): Promise<SyncRepositoriesActivityResult> {
  try {
    const { login } = input.source;
    const token = await resolveIngestionToken({ source: input.source });

    // Stamped before the first page, never after the last, so a push arriving
    // during the walk still compares as newer than the watermark it advances.
    const observedAt = new Date().toISOString();

    const collected: IngestedRepository[] = [];
    let privateSkippedCount = 0;
    let cursor: string | null = null;
    let page = 0;
    let hasNextPage = true;

    while (hasNextPage && page < GITHUB_REPOSITORY_PAGE_LIMIT) {
      const connection = await readRepositoryPage({
        accessToken: token.accessToken,
        login,
        cursor,
      });

      const { pageInfo, nodes } = connection;
      const readable = nodes.filter(
        // A null node is a repository the token can no longer read; skip it
        // rather than failing the page. databaseId null means the same.
        (node): node is GithubRepositoryNode => node?.databaseId != null,
      );

      // Nobody consented to an imported profile, so a private repository of
      // theirs is categorically not ours to store — and the import credential
      // is supposed to be scopeless, so seeing one at all means it is not.
      // A linked candidate's own privates are their own decision, so this
      // filter is public-only rather than global.
      const admissible =
        login === null ? readable : readable.filter((node) => !node.isPrivate);
      privateSkippedCount += readable.length - admissible.length;

      collected.push(...admissible.map(toIngestedRepository));

      hasNextPage = pageInfo.hasNextPage;
      cursor = pageInfo.endCursor;
      page += 1;
    }

    await upsertGithubRepositories({
      githubAccountId: input.githubAccountId,
      repositories: collected,
      // Persisted rather than only warned about: past the page guard a
      // repository vanishes with no other record, and evidence gathering has to
      // be able to say the corpus is short rather than report it as complete.
      repositoryListTruncated: hasNextPage,
    });

    const targets = await listRepositoriesForCommitSync({
      githubAccountId: input.githubAccountId,
    });

    // Truncation must be visible: capped data is indistinguishable from absence,
    // and absence read as conflict is the fairness failure this pipeline exists
    // to avoid.
    if (hasNextPage) {
      console.warn(
        `[github] Repository listing truncated at ${collected.length} for account ${input.githubAccountId}; GitHub reported more pages`,
      );
    }
    if (targets.length === GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT) {
      console.warn(
        `[github] Commit sync capped at ${GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT} repositories for account ${input.githubAccountId}`,
      );
    }

    // Loud on purpose: a scopeless token cannot see a private repository, so a
    // nonzero count here is the credential being wrong, not the data.
    if (privateSkippedCount > 0) {
      console.warn(
        `[github] Dropped ${privateSkippedCount} private repositories while importing ${login}; GITHUB_IMPORT_TOKEN has scopes it must not have`,
      );
    }

    return {
      repositoryCount: collected.length,
      wasTruncated: hasNextPage,
      privateSkippedCount,
      targets,
      observedAt,
    };
  } catch (error) {
    throw toInngestError(error);
  }
}
