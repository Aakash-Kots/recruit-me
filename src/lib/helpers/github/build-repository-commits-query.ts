import { GITHUB_COMMIT_PAGE_SIZE } from "@/lib/constants/github";
import type {
  RepositoryCommitsQuery,
  RepositoryCommitSyncTarget,
} from "@/lib/types/github";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AliasedRepository = {
  alias: string;
  repository: RepositoryCommitSyncTarget;
  cursor: string | null;
};

type BuildRepositoryCommitsQueryInput = {
  repositories: RepositoryCommitSyncTarget[];
  /** GraphQL node ID of the candidate, for the `history(author:)` filter. */
  authorId: string;
  /** Per-repository pagination cursors; absent or null starts from the first page. */
  cursorsByRepositoryId: Record<string, string | null>;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Owner, name, cursor and since all travel as variables rather than being
// interpolated, so a repository name can never alter the query it appears in.
/**
 * Build one query fetching a page of candidate-authored commits per repository.
 * Callers re-issue it with only the repositories that still have pages left.
 */
export function buildRepositoryCommitsQuery(
  input: BuildRepositoryCommitsQueryInput,
): RepositoryCommitsQuery {
  const aliased: AliasedRepository[] = input.repositories.map((repository) => ({
    // GraphQL aliases accept only word characters, and GitHub repo ids are numeric.
    alias: `repo_${repository.githubRepoId.replace(/\W/g, "")}`,
    repository,
    cursor: input.cursorsByRepositoryId[repository.githubRepositoryId] ?? null,
  }));

  const variableDeclarations = aliased.flatMap(({ alias }) => [
    `$owner_${alias}: String!`,
    `$name_${alias}: String!`,
    `$cursor_${alias}: String`,
    `$since_${alias}: GitTimestamp`,
  ]);

  const selections = aliased.map(
    ({ alias }) => `  ${alias}: repository(owner: $owner_${alias}, name: $name_${alias}) {
    defaultBranchRef {
      target {
        ... on Commit {
          totalHistory: history { totalCount }
          history(
            first: $pageSize
            after: $cursor_${alias}
            since: $since_${alias}
            author: { id: $authorId }
          ) {
            totalCount
            pageInfo { hasNextPage endCursor }
            nodes {
              oid
              message
              authoredDate
              committedDate
              additions
              deletions
              changedFilesIfAvailable
              author { user { databaseId } }
            }
          }
        }
      }
    }
  }`,
  );

  const variables = Object.fromEntries(
    aliased.flatMap(({ alias, repository, cursor }) => [
      [`owner_${alias}`, repository.ownerLogin],
      [`name_${alias}`, repository.name],
      [`cursor_${alias}`, cursor],
      [`since_${alias}`, repository.historySince],
    ]),
  );

  return {
    query: `query RepositoryCommits($authorId: ID!, $pageSize: Int!, ${variableDeclarations.join(", ")}) {
  rateLimit { cost remaining resetAt nodeCount }
${selections.join("\n")}
}`,
    variables: {
      ...variables,
      authorId: input.authorId,
      pageSize: GITHUB_COMMIT_PAGE_SIZE,
    },
    aliases: aliased.map(({ alias, repository }) => ({
      alias,
      githubRepositoryId: repository.githubRepositoryId,
    })),
  };
}
