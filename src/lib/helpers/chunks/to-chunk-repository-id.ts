import { ChunkType } from "@/lib/enums/chunks";
import { fromCommitClusterSourceId } from "@/lib/helpers/chunks/from-commit-cluster-source-id";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The only place that spans both repository-backed chunk types. Anything else
// returns null rather than guessing, so a resume chunk's source_id can never be
// read as a repository id and hang someone else's work on a candidate.
/** The repository a chunk stands for, or null when it does not stand for one. */
export function toChunkRepositoryId(
  chunkType: ChunkType,
  sourceId: string,
): string | null {
  if (chunkType === ChunkType.RepoSummary) return sourceId;
  if (chunkType !== ChunkType.CommitCluster) return null;

  return fromCommitClusterSourceId(sourceId)?.githubRepositoryId ?? null;
}
