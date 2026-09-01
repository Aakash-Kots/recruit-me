import { GithubCommitAttributionError } from "@/lib/errors/github";
import type { GithubCommitNode, IngestedCommit } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Attribution is the invariant the whole evidence base rests on, and the
// server-side author filter should make a mismatch impossible. If one appears the
// query is not doing what we believe, and storing the row would launder someone
// else's work into this candidate's record.
/** Map a commit node to a row, refusing any commit not authored by the candidate. */
export function toIngestedCommit(
  node: GithubCommitNode,
  candidateGithubUserDatabaseId: string,
): IngestedCommit {
  const authorDatabaseId = node.author?.user?.databaseId;
  if (
    authorDatabaseId === null ||
    authorDatabaseId === undefined ||
    String(authorDatabaseId) !== candidateGithubUserDatabaseId
  ) {
    throw new GithubCommitAttributionError(
      `Commit ${node.oid} came back from an author-filtered query but is attributed to ${String(authorDatabaseId)}, not ${candidateGithubUserDatabaseId}`,
    );
  }

  return {
    sha: node.oid,
    message: node.message,
    authoredAt: new Date(node.authoredDate),
    committedAt: new Date(node.committedDate),
    additions: node.additions,
    deletions: node.deletions,
    changedFileCount: node.changedFilesIfAvailable,
  };
}
