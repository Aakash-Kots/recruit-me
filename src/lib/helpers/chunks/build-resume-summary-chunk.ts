import { CHUNK_MAX_CHARACTERS } from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import type { BuiltChunk, ResumeSummaryChunkSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Prose lines rather than bare comma lists: a list of nouns embeds as a bag of
// tokens, which is what the full-text path already covers well and the dense path
// covers badly. There is no headline to lead with — nothing writes one yet.
/** Compose the one profile-level chunk covering a whole resume. */
export function buildResumeSummaryChunk(
  source: ResumeSummaryChunkSource,
): BuiltChunk {
  const lines: string[] = [];

  if (source.roles.length > 0) {
    const roles = source.roles
      .map((role) => `${role.title} at ${role.companyName}`)
      .join("; ");
    lines.push(`Roles: ${roles}.`);
  }

  if (source.skillNames.length > 0) {
    lines.push(`Skills: ${source.skillNames.join(", ")}.`);
  }

  if (source.education.length > 0) {
    const education = source.education
      .map((entry) =>
        [entry.credential, entry.fieldOfStudy, entry.institution]
          .filter((part): part is string => Boolean(part))
          .join(", "),
      )
      .join("; ");
    lines.push(`Education: ${education}.`);
  }

  return {
    chunkType: ChunkType.ResumeSummary,
    sourceId: source.resumeId,
    content: lines.join("\n").slice(0, CHUNK_MAX_CHARACTERS),
    // A profile-level chunk spans the whole career, so no single date describes it.
    occurredAt: null,
    languages: source.normalizedSkillNames,
  };
}
