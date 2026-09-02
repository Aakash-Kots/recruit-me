import { eq, inArray, sql } from "drizzle-orm";
import type { IngestedRepository } from "@/lib/types/github";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  githubAccount,
  githubRepository,
  githubRepositoryLanguage,
} from "@/server/db/schema";
import type { GithubRepository } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpsertGithubRepositoriesInput = {
  githubAccountId: string;
  repositories: IngestedRepository[];
  /** True when GitHub still had pages left after the page guard stopped. */
  repositoryListTruncated: boolean;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Commit counters and the sync watermark are deliberately absent from the update
// set: they belong to the commit sync, and clobbering them here would re-fetch
// history that was already ingested.
/** Store repository metadata and language byte counts, leaving commit state alone. */
export async function upsertGithubRepositories(
  input: UpsertGithubRepositoriesInput,
): Promise<GithubRepository[]> {
  if (input.repositories.length === 0) return [];
  const database = input.database ?? db;

  return database.transaction(async (transaction) => {
    const stored = await transaction
      .insert(githubRepository)
      .values(
        input.repositories.map((repository) => ({
          githubAccountId: input.githubAccountId,
          githubRepoId: repository.githubRepoId,
          ownerLogin: repository.ownerLogin,
          name: repository.name,
          description: repository.description,
          isFork: repository.isFork,
          isPrivate: repository.isPrivate,
          isArchived: repository.isArchived,
          stargazerCount: repository.stargazerCount,
          primaryLanguage: repository.primaryLanguage,
          topics: repository.topics,
          pushedAt: repository.pushedAt,
        })),
      )
      .onConflictDoUpdate({
        target: [
          githubRepository.githubAccountId,
          githubRepository.githubRepoId,
        ],
        set: {
          ownerLogin: sql`excluded.owner_login`,
          name: sql`excluded.name`,
          description: sql`excluded.description`,
          isFork: sql`excluded.is_fork`,
          isPrivate: sql`excluded.is_private`,
          isArchived: sql`excluded.is_archived`,
          stargazerCount: sql`excluded.stargazer_count`,
          primaryLanguage: sql`excluded.primary_language`,
          topics: sql`excluded.topics`,
          pushedAt: sql`excluded.pushed_at`,
          // $onUpdate does not fire inside a conflict set clause.
          updatedAt: new Date(),
        },
      })
      .returning();

    const languageRows = stored.flatMap((row) => {
      const source = input.repositories.find(
        (repository) => repository.githubRepoId === row.githubRepoId,
      );
      return (source?.languages ?? []).map((language) => ({
        githubRepositoryId: row.id,
        language: language.language,
        byteCount: language.byteCount,
      }));
    });

    // Replaced wholesale because a language can disappear from a repository.
    // Safe to delete: nothing downstream cites a language row by id.
    await transaction.delete(githubRepositoryLanguage).where(
      inArray(
        githubRepositoryLanguage.githubRepositoryId,
        stored.map((row) => row.id),
      ),
    );
    if (languageRows.length > 0) {
      await transaction.insert(githubRepositoryLanguage).values(languageRows);
    }

    // Written on every sync rather than only when true, so a later complete run
    // clears the flag an earlier truncated one set.
    await transaction
      .update(githubAccount)
      .set({ repositoryListTruncated: input.repositoryListTruncated })
      .where(eq(githubAccount.id, input.githubAccountId));

    return stored;
  });
}
