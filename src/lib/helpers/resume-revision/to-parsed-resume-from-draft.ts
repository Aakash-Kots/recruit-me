import type { ParsedResume, ResumeRevisionDraft } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Project an edited draft onto the ParsedResume shape stored as a resume's
 * snapshot, dropping the source-row provenance the parsed payload never carries.
 */
export function toParsedResumeFromDraft(draft: ResumeRevisionDraft): ParsedResume {
  return {
    summary: draft.summary,
    experiences: draft.experiences.map((experience) => ({
      companyName: experience.companyName,
      title: experience.title,
      startedOn: experience.startedOn,
      endedOn: experience.endedOn,
      isCurrent: experience.isCurrent,
      description: experience.description,
    })),
    skills: draft.skills.map((skill) => skill.name),
    education: draft.education.map((entry) => ({
      institution: entry.institution,
      credential: entry.credential,
      fieldOfStudy: entry.fieldOfStudy,
      startedOn: entry.startedOn,
      endedOn: entry.endedOn,
    })),
    projects: draft.projects.map((project) => ({
      name: project.name,
      description: project.description,
      url: project.url,
      startedOn: project.startedOn,
      endedOn: project.endedOn,
    })),
    certifications: draft.certifications.map((certification) => ({
      name: certification.name,
      issuer: certification.issuer,
      issuedOn: certification.issuedOn,
      credentialUrl: certification.credentialUrl,
    })),
    links: draft.links.map((link) => ({ label: link.label, url: link.url })),
  };
}
