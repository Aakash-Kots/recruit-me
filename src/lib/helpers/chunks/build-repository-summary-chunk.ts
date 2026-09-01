import {
  CHUNK_MAX_CHARACTERS,
  REPO_LANGUAGE_MIN_BYTE_SHARE,
} from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { formatChunkMonth } from "@/lib/helpers/chunks/format-chunk-month";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import type { BuiltChunk, RepositoryChunkSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Byte share, not presence: GitHub reports a config file's worth of YAML the same
// way it reports the language a repository is actually written in.
function selectSignificantLanguages(
  repository: RepositoryChunkSource,
): string[] {
  const totalBytes = repository.languages.reduce(
    (total, entry) => total + entry.byteCount,
    0,
  );
  const significant = repository.languages
    .filter(
      (entry) =>
        totalBytes > 0 &&
        entry.byteCount / totalBytes >= REPO_LANGUAGE_MIN_BYTE_SHARE,
    )
    .map((entry) => entry.language);

  // The primary language always counts, even in a repository dominated by one
  // vendored dependency that would otherwise push it under the floor.
  return repository.primaryLanguage
    ? [...new Set([repository.primaryLanguage, ...significant])]
    : significant;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Turn one repository into a chunk describing what it is and when it was worked on. */
export function buildRepositorySummaryChunk(
  repository: RepositoryChunkSource,
): BuiltChunk {
  const languages = selectSignificantLanguages(repository);
  const lines = [`${repository.ownerLogin}/${repository.name}`];

  if (repository.description) lines.push(repository.description);
  if (repository.topics.length > 0) {
    lines.push(`Topics: ${repository.topics.join(", ")}.`);
  }
  if (languages.length > 0) lines.push(`Languages: ${languages.join(", ")}.`);

  const activity = repository.pushedAt
    ? ` Last active ${formatChunkMonth(repository.pushedAt)}.`
    : "";
  lines.push(
    `${repository.candidateCommitCount} commits by the candidate.${activity}`,
  );

  return {
    chunkType: ChunkType.RepoSummary,
    sourceId: repository.id,
    content: lines.join("\n").slice(0, CHUNK_MAX_CHARACTERS),
    occurredAt: repository.pushedAt,
    // Normalized through the resume alias map so a recruiter's "Golang" reaches
    // both a GitHub "Go" and a resume "Golang" with one filter value.
    languages: [...new Set(languages.map((name) => normalizeSkillName(name)))],
  };
}
