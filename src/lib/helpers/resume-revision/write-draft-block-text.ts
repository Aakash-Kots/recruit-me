import { RESUME_DOCUMENT_SEPARATOR } from "@/lib/constants/resume-document";
import { RESUME_EDITABLE_BLOCK_KINDS } from "@/lib/constants/resume-revision";
import { ResumeBlockKind } from "@/lib/enums/resume-revision";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeBlockAnchor,
  ResumeRevisionDraftCertification,
  ResumeRevisionDraftEducation,
  ResumeRevisionDraftExperience,
  ResumeRevisionDraftLink,
  ResumeRevisionDraftProject,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteDraftBlockTextInput = {
  draft: ResumeRevisionDraft;
  anchor: ResumeBlockAnchor;
  text: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Replace one experience in place, leaving every other entry identical. */
function withExperience(
  draft: ResumeRevisionDraft,
  index: number,
  next: ResumeRevisionDraftExperience,
): ResumeRevisionDraft {
  return {
    ...draft,
    experiences: draft.experiences.map((entry, position) =>
      position === index ? next : entry,
    ),
  };
}

/** Replace one education entry in place, leaving every other entry identical. */
function withEducation(
  draft: ResumeRevisionDraft,
  index: number,
  next: ResumeRevisionDraftEducation,
): ResumeRevisionDraft {
  return {
    ...draft,
    education: draft.education.map((entry, position) =>
      position === index ? next : entry,
    ),
  };
}

/** Replace one project in place, leaving every other entry identical. */
function withProject(
  draft: ResumeRevisionDraft,
  index: number,
  next: ResumeRevisionDraftProject,
): ResumeRevisionDraft {
  return {
    ...draft,
    projects: draft.projects.map((entry, position) =>
      position === index ? next : entry,
    ),
  };
}

/** Replace one certification in place, leaving every other entry identical. */
function withCertification(
  draft: ResumeRevisionDraft,
  index: number,
  next: ResumeRevisionDraftCertification,
): ResumeRevisionDraft {
  return {
    ...draft,
    certifications: draft.certifications.map((entry, position) =>
      position === index ? next : entry,
    ),
  };
}

/** Replace one link in place, leaving every other entry identical. */
function withLink(
  draft: ResumeRevisionDraft,
  index: number,
  next: ResumeRevisionDraftLink,
): ResumeRevisionDraft {
  return {
    ...draft,
    links: draft.links.map((entry, position) =>
      position === index ? next : entry,
    ),
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Write text back into the draft field a block reads from. Header and date
 * blocks are deliberate no-ops: the header comes from the profile and dates are
 * structured, so both are edited elsewhere and the draft returns untouched.
 */
export function writeDraftBlockText(
  input: WriteDraftBlockTextInput,
): ResumeRevisionDraft {
  const { draft, anchor, text } = input;
  if (!RESUME_EDITABLE_BLOCK_KINDS.includes(anchor.kind)) return draft;

  const experience = draft.experiences[anchor.entryIndex];
  const education = draft.education[anchor.entryIndex];
  const project = draft.projects[anchor.entryIndex];
  const certification = draft.certifications[anchor.entryIndex];
  const link = draft.links[anchor.entryIndex];
  const trimmed = text.trim();

  switch (anchor.kind) {
    case ResumeBlockKind.ExperienceRole:
      if (!experience || trimmed === "") return draft;
      return withExperience(draft, anchor.entryIndex, {
        ...experience,
        title: trimmed,
      });

    case ResumeBlockKind.ExperienceCompany:
      if (!experience || trimmed === "") return draft;
      return withExperience(draft, anchor.entryIndex, {
        ...experience,
        companyName: trimmed,
      });

    case ResumeBlockKind.ExperienceDescription:
      if (!experience) return draft;
      return withExperience(draft, anchor.entryIndex, {
        ...experience,
        description: trimmed === "" ? null : trimmed,
      });

    // The list is one block to the reader, so a rewrite of it is re-split on the
    // separator the renderer joined it with rather than treated as one skill.
    case ResumeBlockKind.SkillsList:
      return {
        ...draft,
        skills: trimmed
          .split(RESUME_DOCUMENT_SEPARATOR.trim())
          .map((name) => name.trim())
          .filter((name) => name !== "")
          .map((name) => ({ name })),
      };

    case ResumeBlockKind.EducationCredential:
      if (!education) return draft;
      return withEducation(draft, anchor.entryIndex, {
        ...education,
        credential: trimmed === "" ? null : trimmed,
      });

    case ResumeBlockKind.EducationFieldOfStudy:
      if (!education) return draft;
      return withEducation(draft, anchor.entryIndex, {
        ...education,
        fieldOfStudy: trimmed === "" ? null : trimmed,
      });

    case ResumeBlockKind.EducationInstitution:
      if (!education || trimmed === "") return draft;
      return withEducation(draft, anchor.entryIndex, {
        ...education,
        institution: trimmed,
      });

    case ResumeBlockKind.SummaryText:
      return { ...draft, summary: trimmed === "" ? null : trimmed };

    case ResumeBlockKind.ProjectName:
      if (!project || trimmed === "") return draft;
      return withProject(draft, anchor.entryIndex, { ...project, name: trimmed });

    case ResumeBlockKind.ProjectDescription:
      if (!project) return draft;
      return withProject(draft, anchor.entryIndex, {
        ...project,
        description: trimmed === "" ? null : trimmed,
      });

    case ResumeBlockKind.CertificationName:
      if (!certification || trimmed === "") return draft;
      return withCertification(draft, anchor.entryIndex, {
        ...certification,
        name: trimmed,
      });

    case ResumeBlockKind.CertificationIssuer:
      if (!certification) return draft;
      return withCertification(draft, anchor.entryIndex, {
        ...certification,
        issuer: trimmed === "" ? null : trimmed,
      });

    case ResumeBlockKind.LinkLabel:
      if (!link || trimmed === "") return draft;
      return withLink(draft, anchor.entryIndex, { ...link, label: trimmed });

    default:
      return draft;
  }
}
