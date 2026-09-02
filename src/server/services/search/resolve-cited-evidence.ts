import { and, eq, inArray } from "drizzle-orm";
import { GITHUB_BASE_URL } from "@/lib/constants/github";
import type { CitedEvidence } from "@/lib/types/search";
import { dbRead } from "@/server/db/client";
import { githubCommit, githubRepository } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveCitedEvidenceInput = {
  githubRepositoryIds: string[];
  githubCommitIds: string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Shown rather than the full forty, because a sha is only ever a link label.
const COMMIT_SHA_LABEL_LENGTH = 7;

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Turn the ids a verdict cited into links a recruiter can follow. Neither table
 * stores a URL, so both are composed from owner and name — which is also why a
 * commit needs its repository joined before it can be addressed at all.
 */
export async function resolveCitedEvidence(
  input: ResolveCitedEvidenceInput,
): Promise<Map<string, CitedEvidence>> {
  const [repositories, commits] = await Promise.all([
    input.githubRepositoryIds.length === 0
      ? []
      : dbRead
          .select({
            id: githubRepository.id,
            ownerLogin: githubRepository.ownerLogin,
            name: githubRepository.name,
          })
          .from(githubRepository)
          .where(
            and(
              inArray(githubRepository.id, input.githubRepositoryIds),
              // A private repository's link 404s for the recruiter and its
              // owner/name may itself be confidential. Adjudication already
              // excludes them from citations; this is the second lock.
              eq(githubRepository.isPrivate, false),
            ),
          ),
    input.githubCommitIds.length === 0
      ? []
      : dbRead
          .select({
            id: githubCommit.id,
            sha: githubCommit.sha,
            ownerLogin: githubRepository.ownerLogin,
            name: githubRepository.name,
          })
          .from(githubCommit)
          .innerJoin(
            githubRepository,
            eq(githubCommit.githubRepositoryId, githubRepository.id),
          )
          .where(
            and(
              inArray(githubCommit.id, input.githubCommitIds),
              eq(githubRepository.isPrivate, false),
            ),
          ),
  ]);

  // Cited ids carry no foreign key, so an id that resolves to nothing is dropped
  // rather than rendered as a dead link — the trail is the point of the feature.
  return new Map<string, CitedEvidence>([
    ...repositories.map(
      (repository) =>
        [
          repository.id,
          {
            label: `${repository.ownerLogin}/${repository.name}`,
            url: `${GITHUB_BASE_URL}/${repository.ownerLogin}/${repository.name}`,
          },
        ] as const,
    ),
    ...commits.map(
      (commit) =>
        [
          commit.id,
          {
            label: `${commit.ownerLogin}/${commit.name}@${commit.sha.slice(0, COMMIT_SHA_LABEL_LENGTH)}`,
            url: `${GITHUB_BASE_URL}/${commit.ownerLogin}/${commit.name}/commit/${commit.sha}`,
          },
        ] as const,
    ),
  ]);
}
