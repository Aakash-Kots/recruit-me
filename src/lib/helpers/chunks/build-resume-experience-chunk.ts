import { CHUNK_MAX_CHARACTERS } from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { formatChunkMonth } from "@/lib/helpers/chunks/format-chunk-month";
import { matchLanguagesInText } from "@/lib/helpers/chunks/match-languages-in-text";
import type { BuiltChunk, ResumeExperienceChunkSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function formatPeriod(experience: ResumeExperienceChunkSource): string | null {
  const start = experience.startedOn
    ? formatChunkMonth(experience.startedOn)
    : null;
  const end = experience.endedOn
    ? formatChunkMonth(experience.endedOn)
    : experience.isCurrent
      ? "Present"
      : null;

  if (start && end) return `${start} – ${end}`;
  return start ?? end;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Turn one resume role into a chunk, tagged with the skills its prose names. */
export function buildResumeExperienceChunk(
  experience: ResumeExperienceChunkSource,
  normalizedSkillNames: string[],
): BuiltChunk {
  const period = formatPeriod(experience);
  const heading = `${experience.title} at ${experience.companyName}${
    period ? ` (${period})` : ""
  }`;
  const content = [heading, experience.description]
    .filter((part): part is string => Boolean(part))
    .join("\n")
    .slice(0, CHUNK_MAX_CHARACTERS);

  return {
    chunkType: ChunkType.ResumeExperience,
    sourceId: experience.id,
    content,
    // The end of the role, or its start when it is ongoing or has no end date.
    occurredAt: experience.endedOn ?? experience.startedOn,
    languages: matchLanguagesInText(content, normalizedSkillNames),
  };
}
