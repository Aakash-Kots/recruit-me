import { CHUNK_MAX_CHARACTERS } from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { formatChunkPeriod } from "@/lib/helpers/chunks/format-chunk-period";
import { matchLanguagesInText } from "@/lib/helpers/chunks/match-languages-in-text";
import type { BuiltChunk, ResumeExperienceChunkInput } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Turn one resume role into a chunk, tagged with the skills its prose names. */
export function buildResumeExperienceChunk(
  input: ResumeExperienceChunkInput,
): BuiltChunk {
  const { experience, normalizedSkillNames, now } = input;

  const period = formatChunkPeriod(experience);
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
    // When the work was last live, as in every other builder. startedOn would
    // date a six-year current role as the oldest thing the candidate has.
    occurredAt: experience.isCurrent
      ? now
      : (experience.endedOn ?? experience.startedOn),
    languages: matchLanguagesInText(content, normalizedSkillNames),
  };
}
