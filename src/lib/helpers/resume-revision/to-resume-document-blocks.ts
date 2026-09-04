import { RESUME_BLOCK_SECTIONS } from "@/lib/constants/resume-revision";
import { ResumeBlockKind } from "@/lib/enums/resume-revision";
import { readDraftBlockText } from "@/lib/helpers/resume-revision/read-draft-block-text";
import { toResumeBlockId } from "@/lib/helpers/resume-revision/to-resume-block-id";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeBlockAnchor,
  ResumeDocumentBlock,
  ResumeRevisionHeader,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToResumeDocumentBlocksInput = {
  draft: ResumeRevisionDraft;
  header: ResumeRevisionHeader;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HEADER_BLOCK_KINDS = [
  ResumeBlockKind.HeaderName,
  ResumeBlockKind.HeaderHeadline,
  ResumeBlockKind.HeaderContact,
] as const;

const EXPERIENCE_BLOCK_KINDS = [
  ResumeBlockKind.ExperienceRole,
  ResumeBlockKind.ExperienceCompany,
  ResumeBlockKind.ExperienceDates,
  ResumeBlockKind.ExperienceDescription,
] as const;

const EDUCATION_BLOCK_KINDS = [
  ResumeBlockKind.EducationCredential,
  ResumeBlockKind.EducationFieldOfStudy,
  ResumeBlockKind.EducationInstitution,
  ResumeBlockKind.EducationDates,
] as const;

const PROJECT_BLOCK_KINDS = [
  ResumeBlockKind.ProjectName,
  ResumeBlockKind.ProjectDescription,
  ResumeBlockKind.ProjectUrl,
  ResumeBlockKind.ProjectDates,
] as const;

const CERTIFICATION_BLOCK_KINDS = [
  ResumeBlockKind.CertificationName,
  ResumeBlockKind.CertificationIssuer,
  ResumeBlockKind.CertificationDate,
  ResumeBlockKind.CertificationUrl,
] as const;

const LINK_BLOCK_KINDS = [
  ResumeBlockKind.LinkLabel,
  ResumeBlockKind.LinkUrl,
] as const;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Flatten the draft into the ordered blocks the document renders, the prompt
 * names, and highlights resolve against. Empty fields produce no block, so the
 * model is never invited to comment on text the reader cannot see.
 */
export function toResumeDocumentBlocks(
  input: ToResumeDocumentBlocksInput,
): ResumeDocumentBlock[] {
  // Reading order, which is also the order the rendered document lays them out.
  const anchors: ResumeBlockAnchor[] = [
    ...HEADER_BLOCK_KINDS.map((kind) => ({ kind, entryIndex: 0 })),
    { kind: ResumeBlockKind.SummaryText, entryIndex: 0 },
    ...input.draft.experiences.flatMap((_, entryIndex) =>
      EXPERIENCE_BLOCK_KINDS.map((kind) => ({ kind, entryIndex })),
    ),
    ...input.draft.projects.flatMap((_, entryIndex) =>
      PROJECT_BLOCK_KINDS.map((kind) => ({ kind, entryIndex })),
    ),
    { kind: ResumeBlockKind.SkillsList, entryIndex: 0 },
    ...input.draft.education.flatMap((_, entryIndex) =>
      EDUCATION_BLOCK_KINDS.map((kind) => ({ kind, entryIndex })),
    ),
    ...input.draft.certifications.flatMap((_, entryIndex) =>
      CERTIFICATION_BLOCK_KINDS.map((kind) => ({ kind, entryIndex })),
    ),
    ...input.draft.links.flatMap((_, entryIndex) =>
      LINK_BLOCK_KINDS.map((kind) => ({ kind, entryIndex })),
    ),
  ];

  return anchors.flatMap((anchor) => {
    const text = readDraftBlockText({
      draft: input.draft,
      header: input.header,
      anchor,
    });
    if (text === null || text === "") return [];
    return [
      {
        id: toResumeBlockId(anchor),
        anchor,
        section: RESUME_BLOCK_SECTIONS[anchor.kind],
        text,
      },
    ];
  });
}
