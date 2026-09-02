import type { CommitClusterKey } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The inverse of toCommitClusterSourceId, and the only other place that knows
// the format. Reading a cluster back out is how ranking recovers which
// repository and which quarter a chunk stands for.
/** Split a commit-cluster `source_id`, or null if it is not one. */
export function fromCommitClusterSourceId(
  sourceId: string,
): CommitClusterKey | null {
  // A repository id is a uuid and a window key is a quarter, so neither half
  // contains the separator; splitting on the first one is unambiguous.
  const separatorIndex = sourceId.indexOf(":");
  if (separatorIndex <= 0) return null;

  const githubRepositoryId = sourceId.slice(0, separatorIndex);
  const windowKey = sourceId.slice(separatorIndex + 1);
  if (windowKey.length === 0) return null;

  return { githubRepositoryId, windowKey };
}
