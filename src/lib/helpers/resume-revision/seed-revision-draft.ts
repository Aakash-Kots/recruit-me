import type { ResumeRevisionDraft } from "@/lib/schemas";
import type { SeedRevisionDraftInput } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Render a stored date column as the "YYYY-MM-DD" string the draft form edits. */
function toDraftDate(value: Date | null): string | null {
  return value?.toISOString().slice(0, 10) ?? null;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Seed the editable draft from the live resume rows, keeping each row's id so
 * an applied revision can preserve the experiences whose text never changed.
 */
export function seedRevisionDraft(
  input: SeedRevisionDraftInput,
): ResumeRevisionDraft {
  return {
    summary: input.summary,
    experiences: input.experiences.map((experience) => ({
      sourceExperienceId: experience.id,
      companyName: experience.companyName,
      title: experience.title,
      startedOn: toDraftDate(experience.startedOn),
      endedOn: toDraftDate(experience.endedOn),
      isCurrent: experience.isCurrent,
      description: experience.description,
    })),
    skills: input.skills.map((skill) => ({ name: skill.name })),
    education: input.education.map((entry) => ({
      institution: entry.institution,
      credential: entry.credential,
      fieldOfStudy: entry.fieldOfStudy,
      startedOn: toDraftDate(entry.startedOn),
      endedOn: toDraftDate(entry.endedOn),
    })),
    projects: input.projects.map((project) => ({
      name: project.name,
      description: project.description,
      url: project.url,
      startedOn: toDraftDate(project.startedOn),
      endedOn: toDraftDate(project.endedOn),
    })),
    certifications: input.certifications.map((certification) => ({
      name: certification.name,
      issuer: certification.issuer,
      issuedOn: toDraftDate(certification.issuedOn),
      credentialUrl: certification.credentialUrl,
    })),
    links: input.links.map((link) => ({ label: link.label, url: link.url })),
  };
}
