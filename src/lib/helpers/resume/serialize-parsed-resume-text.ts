import type { ParsedResume } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ParsedExperience = ParsedResume["experiences"][number];
type ParsedEducation = ParsedResume["education"][number];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Join a start and end into "start - end", or whichever single side is known. */
function formatDateRange(start: string | null, end: string | null): string | null {
  if (start && end) return `${start} - ${end}`;
  return start ?? end;
}

/** Render one experience as a heading, its dates, and the candidate's prose. */
function serializeExperience(experience: ParsedExperience): string {
  const lines = [`${experience.title} — ${experience.companyName}`];
  const range = formatDateRange(
    experience.startedOn,
    experience.isCurrent ? "Present" : experience.endedOn,
  );
  if (range) lines.push(range);
  if (experience.description) lines.push(experience.description);
  return lines.join("\n");
}

/** Render one education entry as a credential heading and its dates. */
function serializeEducation(entry: ParsedEducation): string {
  const credential = [entry.credential, entry.fieldOfStudy]
    .filter((part) => part !== null)
    .join(", ");
  const heading = credential
    ? `${credential} — ${entry.institution}`
    : entry.institution;
  const range = formatDateRange(entry.startedOn, entry.endedOn);
  return range ? `${heading}\n${range}` : heading;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Flatten a parsed resume into a deterministic plain-text layer, so a revised
 * resume keeps an `extractedText` a later analysis can read the same as a parse.
 */
export function serializeParsedResumeText(parsed: ParsedResume): string {
  const sections: string[] = [];
  if (parsed.experiences.length > 0) {
    sections.push(
      ["Experience", ...parsed.experiences.map(serializeExperience)].join("\n\n"),
    );
  }
  if (parsed.skills.length > 0) {
    sections.push(`Skills\n${parsed.skills.map((skill) => skill.name).join(", ")}`);
  }
  if (parsed.education.length > 0) {
    sections.push(
      ["Education", ...parsed.education.map(serializeEducation)].join("\n\n"),
    );
  }
  return sections.join("\n\n");
}
