import { GithubCommitAttributionError } from "@/lib/errors/github";
import type { GithubCommitNode, IngestedCommit } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Attribution is the invariant the whole evidence base rests on, and the
// server-side author filter should make a mismatch impossible. If one appears the
// query is not doing what we believe, and storing the row would launder someone
// else's work into this candidate's record.
// An unresolved author says nothing about who wrote the commit, so it is dropped
// rather than thrown on: one such row used to abort a whole account's ingest.
/** Map a commit node to a row, or null when its author cannot be resolved. */
export function toIngestedCommit(
  node: GithubCommitNode,
  candidateGithubUserDatabaseId: string,
): IngestedCommit | null {
  const authorDatabaseId = node.author?.user?.databaseId;
  if (authorDatabaseId === null || authorDatabaseId === undefined) return null;

  if (String(authorDatabaseId) !== candidateGithubUserDatabaseId) {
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
