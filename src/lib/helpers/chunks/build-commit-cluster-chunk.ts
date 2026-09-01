import { CHUNK_MAX_CHARACTERS } from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { formatCommitQuarter } from "@/lib/helpers/chunks/format-commit-quarter";
import { toCommitClusterSourceId } from "@/lib/helpers/chunks/to-commit-cluster-source-id";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import type { BuiltChunk, CommitClusterChunkSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Assemble one repository quarter into a chunk. The header is rendered from rows
 * we already hold and only the prose is synthesized, so the model can describe
 * the work without being able to misstate which work it was.
 */
export function buildCommitClusterChunk(
  source: CommitClusterChunkSource,
): BuiltChunk {
  const languages =
    source.languages.length > 0
      ? ` Languages: ${source.languages.join(", ")}.`
      : "";
  const content = [
    `${source.ownerLogin}/${source.name} — ${formatCommitQuarter(source.windowKey)}.`,
    `${source.commitCount} commits by the candidate.${languages}`,
    source.summary,
  ]
    .join("\n")
    .slice(0, CHUNK_MAX_CHARACTERS);

  return {
    chunkType: ChunkType.CommitCluster,
    sourceId: toCommitClusterSourceId(source),
    content,
    occurredAt: source.latestAuthoredAt,
    // Normalized like the repository chunk's, or one filter value would reach a
    // repository's summary chunk and miss its cluster chunks.
    languages: [...new Set(source.languages.map((name) => normalizeSkillName(name)))],
  };
}
