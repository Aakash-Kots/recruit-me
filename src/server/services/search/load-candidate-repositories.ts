import { and, eq, inArray } from "drizzle-orm";
import { selectSignificantRepositoryLanguages } from "@/lib/helpers/chunks/select-significant-repository-languages";
import { rankCandidateRepositories } from "@/lib/helpers/search/rank-candidate-repositories";
import type { CandidateRepository } from "@/lib/types/search";
import { dbRead } from "@/server/db/client";
import {
  githubAccount,
  githubRepository,
  githubRepositoryLanguage,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadCandidateRepositoriesInput = {
  candidateProfileIds: string[];
  /** Every repository this run leaned on: matched chunks, activity, and citations. */
  githubRepositoryIds: string[];
  /** The subset this query matched, which is what the ranking puts first. */
  matchedGithubRepositoryIds: string[];
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Read the repositories a result card shows, capped per person and ordered by
 * the candidate's own footprint rather than by the repository's popularity.
 * Attribution comes from the account join, never from the caller's id list, so a
 * citation naming someone else's repository cannot be hung on this candidate.
 */
export async function loadCandidateRepositories(
  input: LoadCandidateRepositoriesInput,
): Promise<CandidateRepository[]> {
  if (
    input.candidateProfileIds.length === 0 ||
    input.githubRepositoryIds.length === 0
  ) {
    return [];
  }

  const matched = new Set(input.matchedGithubRepositoryIds);

  const rows = await dbRead
    .select({
      candidateProfileId: githubAccount.candidateProfileId,
      githubRepositoryId: githubRepository.id,
      ownerLogin: githubRepository.ownerLogin,
      name: githubRepository.name,
      description: githubRepository.description,
      topics: githubRepository.topics,
      primaryLanguage: githubRepository.primaryLanguage,
      stargazerCount: githubRepository.stargazerCount,
      candidateCommitCount: githubRepository.candidateCommitCount,
      pushedAt: githubRepository.pushedAt,
    })
    .from(githubRepository)
    .innerJoin(
      githubAccount,
      eq(githubRepository.githubAccountId, githubAccount.id),
    )
    .where(
      and(
        inArray(githubAccount.candidateProfileId, input.candidateProfileIds),
        inArray(githubRepository.id, input.githubRepositoryIds),
        // Claim citations are gathered over private repositories too, because
        // verification reads them and never renders them. This is the lock that
        // keeps one from reaching a recruiter's screen as a name and a link.
        eq(githubRepository.isPrivate, false),
        // A fork is someone else's work — the same line the chunk corpus draws.
        eq(githubRepository.isFork, false),
      ),
    );

  const grouped = new Map<string, CandidateRepository[]>();
  for (const row of rows) {
    grouped.set(row.candidateProfileId, [
      ...(grouped.get(row.candidateProfileId) ?? []),
      {
        candidateProfileId: row.candidateProfileId,
        githubRepositoryId: row.githubRepositoryId,
        ownerLogin: row.ownerLogin,
        name: row.name,
        description: row.description,
        languages: [],
        topics: row.topics,
        stargazerCount: row.stargazerCount,
        candidateCommitCount: row.candidateCommitCount,
        lastActiveAt: row.pushedAt,
        isMatched: matched.has(row.githubRepositoryId),
      },
    ]);
  }

  // Capped before the language read, not after: languages are the only join here,
  // and reading them for repositories no card will show is the whole cost.
  const selected = [...grouped.values()].flatMap(rankCandidateRepositories);
  if (selected.length === 0) return [];

  const languageRows = await dbRead
    .select({
      githubRepositoryId: githubRepositoryLanguage.githubRepositoryId,
      language: githubRepositoryLanguage.language,
      byteCount: githubRepositoryLanguage.byteCount,
    })
    .from(githubRepositoryLanguage)
    .where(
      inArray(
        githubRepositoryLanguage.githubRepositoryId,
        selected.map((repository) => repository.githubRepositoryId),
      ),
    );

  const primaryById = new Map(
    rows.map((row) => [row.githubRepositoryId, row.primaryLanguage]),
  );

  return selected.map((repository) => ({
    ...repository,
    // The same significance filter the repo chunk is written with, so a chip and
    // the indexed text can never disagree about what a repository is written in.
    languages: selectSignificantRepositoryLanguages({
      primaryLanguage: primaryById.get(repository.githubRepositoryId) ?? null,
      languages: languageRows.filter(
        (row) => row.githubRepositoryId === repository.githubRepositoryId,
      ),
    }),
  }));
}
