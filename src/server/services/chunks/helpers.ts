import { and, eq, inArray, isNull } from "drizzle-orm";
import { selectSignificantRepositoryLanguages } from "@/lib/helpers/chunks/select-significant-repository-languages";
import { truncateCommitClusterMessages } from "@/lib/helpers/chunks/truncate-commit-cluster-messages";
import type {
  CommitCluster,
  CommitClusterCandidate,
  CommitClusterSource,
} from "@/lib/types/chunks";
import type { DbOrTransaction } from "@/server/db/client";
import {
  githubAccount,
  githubCommit,
  githubRepository,
  githubRepositoryLanguage,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadCommitClusterCandidatesInput = {
  candidateProfileId: string;
  /** Narrows to one repository; omitted, the whole profile is read. */
  githubRepositoryId?: string;
  database: DbOrTransaction;
};

type LoadCommitClusterSourcesInput = {
  clusters: CommitCluster[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/**
 * Read the commits eligible to form clusters. Message text is deliberately left
 * out: unnarrowed this spans a candidate's entire ingested history.
 */
export async function loadCommitClusterCandidates(
  input: LoadCommitClusterCandidatesInput,
): Promise<CommitClusterCandidate[]> {
  return input.database
    .select({
      id: githubCommit.id,
      githubRepositoryId: githubCommit.githubRepositoryId,
      authoredAt: githubCommit.authoredAt,
    })
    .from(githubCommit)
    .innerJoin(
      githubRepository,
      eq(githubCommit.githubRepositoryId, githubRepository.id),
    )
    .innerJoin(
      githubAccount,
      eq(githubRepository.githubAccountId, githubAccount.id),
    )
    .where(
      and(
        eq(githubAccount.candidateProfileId, input.candidateProfileId),
        // A fork is someone else's work, and a private repository's name would
        // be published to recruiters by the chunk text itself.
        eq(githubRepository.isFork, false),
        eq(githubRepository.isPrivate, false),
        // The anti-gaming filters have to reach chunking and not only evidence,
        // or discounted work walks back in through retrieval.
        isNull(githubCommit.exclusionReason),
        ...(input.githubRepositoryId
          ? [eq(githubCommit.githubRepositoryId, input.githubRepositoryId)]
          : []),
      ),
    );
}

/**
 * Attach the repository facts and commit messages that both the planning and the
 * summarizing stage read, so the two can never disagree about what a cluster is.
 */
export async function loadCommitClusterSources(
  input: LoadCommitClusterSourcesInput,
): Promise<CommitClusterSource[]> {
  if (input.clusters.length === 0) return [];

  const repositoryIds = [
    ...new Set(input.clusters.map((cluster) => cluster.githubRepositoryId)),
  ];
  const commitIds = input.clusters.flatMap(
    (cluster) => cluster.selectedCommitIds,
  );

  const [repositories, languageRows, commits] = await Promise.all([
    input.database
      .select({
        id: githubRepository.id,
        ownerLogin: githubRepository.ownerLogin,
        name: githubRepository.name,
        primaryLanguage: githubRepository.primaryLanguage,
      })
      .from(githubRepository)
      .where(inArray(githubRepository.id, repositoryIds)),
    input.database
      .select()
      .from(githubRepositoryLanguage)
      .where(inArray(githubRepositoryLanguage.githubRepositoryId, repositoryIds)),
    input.database
      .select({
        id: githubCommit.id,
        sha: githubCommit.sha,
        message: githubCommit.message,
      })
      .from(githubCommit)
      .where(inArray(githubCommit.id, commitIds)),
  ]);

  const commitById = new Map(commits.map((commit) => [commit.id, commit]));

  return input.clusters.flatMap((cluster) => {
    const repository = repositories.find(
      (candidate) => candidate.id === cluster.githubRepositoryId,
    );
    if (!repository) return [];

    // Ordered by the cluster's own selection rather than by whatever the query
    // returned: the fingerprint hashes this sequence, so a wobbling order would
    // re-summarize an unchanged window on every resync.
    const messages = cluster.selectedCommitIds.flatMap((commitId) => {
      const commit = commitById.get(commitId);
      return commit ? [{ sha: commit.sha, message: commit.message }] : [];
    });

    return [
      {
        ...cluster,
        ownerLogin: repository.ownerLogin,
        name: repository.name,
        // Byte counts are measured at HEAD over the whole repository, so pinning
        // them to a past quarter is a deliberate approximation, not a claim.
        languages: selectSignificantRepositoryLanguages({
          primaryLanguage: repository.primaryLanguage,
          languages: languageRows.filter(
            (row) => row.githubRepositoryId === repository.id,
          ),
        }),
        messages: truncateCommitClusterMessages(messages),
      },
    ];
  });
}
