import type { CommitClusterKey } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A cluster has no source row, so its key is derived. The repository id is a
// locally generated uuid, which is what keeps this unique across candidates —
// githubRepoId is shared between everyone who contributed to the repository.
/** Build the stable `source_id` one repository quarter is stored under. */
export function toCommitClusterSourceId(cluster: CommitClusterKey): string {
  return `${cluster.githubRepositoryId}:${cluster.windowKey}`;
}
