import { RESUME_DOCUMENT_SEPARATOR } from "@/lib/constants/resume-document";
import { ResumeBlockKind } from "@/lib/enums/resume-revision";
import { formatResumeDateRange } from "@/lib/helpers/resume-revision/format-resume-date-range";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeBlockAnchor,
  ResumeRevisionHeader,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadDraftBlockTextInput = {
  draft: ResumeRevisionDraft;
  header: ResumeRevisionHeader;
  anchor: ResumeBlockAnchor;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * The single definition of what text a block holds. The document renderer, the
 * analysis prompt, and Undo all read through here, so none can drift apart.
 * Returns null when the anchored entry no longer exists or the field is empty.
 */
export function readDraftBlockText(
  input: ReadDraftBlockTextInput,
): string | null {
  const { draft, header, anchor } = input;
  const experience = draft.experiences[anchor.entryIndex];
  const education = draft.education[anchor.entryIndex];
  const project = draft.projects[anchor.entryIndex];
  const certification = draft.certifications[anchor.entryIndex];
  const link = draft.links[anchor.entryIndex];

  switch (anchor.kind) {
    case ResumeBlockKind.HeaderName:
      return header.name || null;
    case ResumeBlockKind.HeaderHeadline:
      return header.headline;
    case ResumeBlockKind.HeaderContact:
      return (
        [header.email, header.location]
          .filter((part) => part !== null && part !== "")
          .join(RESUME_DOCUMENT_SEPARATOR) || null
      );
    case ResumeBlockKind.ExperienceRole:
      return experience?.title ?? null;
    case ResumeBlockKind.ExperienceCompany:
      return experience?.companyName ?? null;
    case ResumeBlockKind.ExperienceDates:
      return experience ? formatResumeDateRange(experience) : null;
    case ResumeBlockKind.ExperienceDescription:
      return experience?.description ?? null;
    case ResumeBlockKind.SkillsList:
      return (
        draft.skills.map((skill) => skill.name).join(RESUME_DOCUMENT_SEPARATOR) ||
        null
      );
    case ResumeBlockKind.EducationCredential:
      return education?.credential ?? null;
    case ResumeBlockKind.EducationFieldOfStudy:
      return education?.fieldOfStudy ?? null;
    case ResumeBlockKind.EducationInstitution:
      return education?.institution ?? null;
    case ResumeBlockKind.EducationDates:
      return education ? formatResumeDateRange(education) : null;
    case ResumeBlockKind.SummaryText:
      return draft.summary;
    case ResumeBlockKind.ProjectName:
      return project?.name ?? null;
    case ResumeBlockKind.ProjectDescription:
      return project?.description ?? null;
    case ResumeBlockKind.ProjectUrl:
      return project?.url ?? null;
    case ResumeBlockKind.ProjectDates:
      return project ? formatResumeDateRange(project) : null;
    case ResumeBlockKind.CertificationName:
      return certification?.name ?? null;
    case ResumeBlockKind.CertificationIssuer:
      return certification?.issuer ?? null;
    case ResumeBlockKind.CertificationDate:
      return certification?.issuedOn ?? null;
    case ResumeBlockKind.CertificationUrl:
      return certification?.credentialUrl ?? null;
    case ResumeBlockKind.LinkLabel:
      return link?.label ?? null;
    case ResumeBlockKind.LinkUrl:
      return link?.url ?? null;
  }
}
