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
  RepositoryCommitSyncTarget,
} from "@/lib/types/github";
import { githubGraphqlRequest } from "@/server/github/graphql-client";
import { findGithubAccountToken } from "@/server/services/github/find-github-account-token";
import { listRepositoriesForCommitSync } from "@/server/services/github/list-repositories-for-commit-sync";
import { upsertGithubRepositories } from "@/server/services/github/upsert-github-repositories";
import { assertRateLimitHeadroom } from "./assert-rate-limit-headroom";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SyncRepositoriesActivityInput = {
  candidateProfileId: string;
  githubAccountId: string;
};

type SyncRepositoriesActivityResult = {
  repositoryCount: number;
  /** True when GitHub still had pages left, so the profile under-reports. */
  wasTruncated: boolean;
  targets: RepositoryCommitSyncTarget[];
  /**
   * ISO instant the `pushedAt` values below were read at, which is what the
   * commit watermark advances to. Taken before the listing rather than after it,
   * so a push landing mid-listing still compares as newer.
   */
  observedAt: string;
};

type RepositoriesResponse = {
  viewer: {
    repositories: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      nodes: (GithubRepositoryNode | null)[];
    };
  };
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// ORGANIZATION_MEMBER and COLLABORATOR are included because a professional's real
// work usually is not in repositories they personally own.
const REPOSITORIES_QUERY = `query IngestRepositories($pageSize: Int!, $cursor: String, $languageLimit: Int!) {
  rateLimit { cost remaining resetAt nodeCount }
  viewer {
    repositories(
      first: $pageSize
      after: $cursor
      ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
      orderBy: { field: PUSHED_AT, direction: DESC }
    ) {
      pageInfo { hasNextPage endCursor }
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
      }
    }
  }
}`;

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Store metadata and languages for every repository, then pick which need commits. */
export async function executeSyncRepositoriesActivity(
  input: SyncRepositoriesActivityInput,
): Promise<SyncRepositoriesActivityResult> {
  try {
    const token = await findGithubAccountToken({
      candidateProfileId: input.candidateProfileId,
    });

    // Stamped before the first page, never after the last, so a push arriving
    // during the walk still compares as newer than the watermark it advances.
    const observedAt = new Date().toISOString();

    const collected: IngestedRepository[] = [];
    let cursor: string | null = null;
    let page = 0;
    let hasNextPage = true;

    while (hasNextPage && page < GITHUB_REPOSITORY_PAGE_LIMIT) {
      const result = await githubGraphqlRequest<RepositoriesResponse>({
        query: REPOSITORIES_QUERY,
        variables: {
          pageSize: GITHUB_REPOSITORY_PAGE_SIZE,
          cursor,
          languageLimit: GITHUB_REPOSITORY_LANGUAGE_LIMIT,
        },
        accessToken: token.accessToken,
      });

      assertRateLimitHeadroom(result.rateLimit);

      const pageInfo: RepositoriesResponse["viewer"]["repositories"]["pageInfo"] =
        result.data.viewer.repositories.pageInfo;
      const { nodes } = result.data.viewer.repositories;
      collected.push(
        // A null node is a repository the token can no longer read; skip it
        // rather than failing the page. databaseId null means the same.
        ...nodes
          .filter(
            (node): node is GithubRepositoryNode => node?.databaseId != null,
          )
          .map(toIngestedRepository),
      );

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

    return {
      repositoryCount: collected.length,
      wasTruncated: hasNextPage,
      targets,
      observedAt,
    };
  } catch (error) {
    throw toInngestError(error);
  }
}
