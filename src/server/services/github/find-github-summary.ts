import { and, desc, eq, sql } from "drizzle-orm";
import {
  GITHUB_BASE_URL,
  GITHUB_PROFILE_TOP_LANGUAGE_LIMIT,
  GITHUB_PROFILE_TOP_REPOSITORY_LIMIT,
} from "@/lib/constants/github";
import type { GithubProfileSummary } from "@/lib/types/github";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  candidateProfile,
  githubAccount,
  githubRepository,
  githubRepositoryLanguage,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindGithubSummaryInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Null when no ingested account exists, so the profile can omit the section
// rather than render an empty one that reads as a failed sync.
/** Summarize a candidate's public, non-fork GitHub work for their own profile. */
export async function findGithubSummary(
  input: FindGithubSummaryInput,
): Promise<GithubProfileSummary | null> {
  const database = input.database ?? db;

  const [account] = await database
    .select({ id: githubAccount.id, login: githubAccount.login })
    .from(githubAccount)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, githubAccount.candidateProfileId),
    )
    .where(eq(candidateProfile.userId, input.userId))
    .limit(1);

  if (!account) return null;

  // The footprint recruiters see: forks and private repositories are neither
  // counted nor highlighted.
  const publicRepositories = and(
    eq(githubRepository.githubAccountId, account.id),
    eq(githubRepository.isFork, false),
    eq(githubRepository.isPrivate, false),
  );

  const [totalsRows, languageRows, repositoryRows] = await Promise.all([
    database
      .select({
        repositoryCount: sql<number>`count(*)::int`,
        candidateCommitCount: sql<number>`coalesce(sum(${githubRepository.candidateCommitCount}), 0)::int`,
      })
      .from(githubRepository)
      .where(publicRepositories),
    database
      .select({ language: githubRepositoryLanguage.language })
      .from(githubRepositoryLanguage)
      .innerJoin(
        githubRepository,
        eq(githubRepository.id, githubRepositoryLanguage.githubRepositoryId),
      )
      .where(publicRepositories)
      .groupBy(githubRepositoryLanguage.language)
      .orderBy(desc(sql`sum(${githubRepositoryLanguage.byteCount})`))
      .limit(GITHUB_PROFILE_TOP_LANGUAGE_LIMIT),
    database
      .select({
        ownerLogin: githubRepository.ownerLogin,
        name: githubRepository.name,
        description: githubRepository.description,
        primaryLanguage: githubRepository.primaryLanguage,
        stargazerCount: githubRepository.stargazerCount,
        candidateCommitCount: githubRepository.candidateCommitCount,
      })
      .from(githubRepository)
      .where(publicRepositories)
      .orderBy(
        desc(githubRepository.candidateCommitCount),
        desc(githubRepository.stargazerCount),
      )
      .limit(GITHUB_PROFILE_TOP_REPOSITORY_LIMIT),
  ]);

  const totals = totalsRows[0];

  return {
    login: account.login,
    repositoryCount: totals?.repositoryCount ?? 0,
    candidateCommitCount: totals?.candidateCommitCount ?? 0,
    topLanguages: languageRows.map((row) => row.language),
    topRepositories: repositoryRows.map((repository) => ({
      nameWithOwner: `${repository.ownerLogin}/${repository.name}`,
      url: `${GITHUB_BASE_URL}/${repository.ownerLogin}/${repository.name}`,
      description: repository.description,
      primaryLanguage: repository.primaryLanguage,
      stargazerCount: repository.stargazerCount,
      candidateCommitCount: repository.candidateCommitCount,
    })),
  };
}
