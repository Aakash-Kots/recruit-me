import type { ParsedResume } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ParsedExperience = ParsedResume["experiences"][number];
type ParsedEducation = ParsedResume["education"][number];
type ParsedProject = ParsedResume["projects"][number];
type ParsedCertification = ParsedResume["certifications"][number];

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

/** Render one project as a heading, its dates, its link, and its prose. */
function serializeProject(project: ParsedProject): string {
  const lines = [project.name];
  const range = formatDateRange(project.startedOn, project.endedOn);
  if (range) lines.push(range);
  if (project.url) lines.push(project.url);
  if (project.description) lines.push(project.description);
  return lines.join("\n");
}

/** Render one certification as a heading and whatever else it states. */
function serializeCertification(certification: ParsedCertification): string {
  const heading = certification.issuer
    ? `${certification.name} — ${certification.issuer}`
    : certification.name;
  const lines = [heading];
  if (certification.issuedOn) lines.push(certification.issuedOn);
  if (certification.credentialUrl) lines.push(certification.credentialUrl);
  return lines.join("\n");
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
  if (parsed.summary) sections.push(`Summary\n${parsed.summary}`);
  if (parsed.links.length > 0) {
    sections.push(
      `Links\n${parsed.links.map((link) => `${link.label}: ${link.url}`).join("\n")}`,
    );
  }
  if (parsed.experiences.length > 0) {
    sections.push(
      ["Experience", ...parsed.experiences.map(serializeExperience)].join("\n\n"),
    );
  }
  if (parsed.projects.length > 0) {
    sections.push(
      ["Projects", ...parsed.projects.map(serializeProject)].join("\n\n"),
    );
  }
  if (parsed.skills.length > 0) {
    sections.push(`Skills\n${parsed.skills.join(", ")}`);
  }
  if (parsed.education.length > 0) {
    sections.push(
      ["Education", ...parsed.education.map(serializeEducation)].join("\n\n"),
    );
  }
  if (parsed.certifications.length > 0) {
    sections.push(
      ["Certifications", ...parsed.certifications.map(serializeCertification)].join(
        "\n\n",
      ),
    );
  }
  return sections.join("\n\n");
}
