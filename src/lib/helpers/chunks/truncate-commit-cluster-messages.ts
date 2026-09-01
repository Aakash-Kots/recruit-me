import { COMMIT_CLUSTER_MESSAGE_CHAR_LIMIT } from "@/lib/constants/chunks";
import type { CommitClusterMessage } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The single source of truth for what a summary call reads, because the
// fingerprint hashes this same output. Truncating in one place and hashing in
// another would let a message change without moving the hash.
/** Cut each commit message down to the span the summary call sees. */
export function truncateCommitClusterMessages(
  commits: CommitClusterMessage[],
): CommitClusterMessage[] {
  return commits.map((commit) => ({
    sha: commit.sha,
    message: commit.message.slice(0, COMMIT_CLUSTER_MESSAGE_CHAR_LIMIT).trim(),
  }));
}
