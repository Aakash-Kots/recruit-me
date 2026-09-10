"use client";
import type { CSSProperties } from "react";
import { RevisionDocumentBlock } from "@/app/dashboard/(shell)/resume/revise/components/revision-document-block";
import { RevisionDocumentPage } from "@/app/dashboard/(shell)/resume/revise/components/revision-document-page";
import {
  RESUME_DOCUMENT_COLORS,
  RESUME_DOCUMENT_CREDENTIAL_SEPARATOR,
  RESUME_DOCUMENT_ENTRY_SEPARATOR,
  RESUME_DOCUMENT_LAYOUT,
} from "@/lib/constants/resume-document";
import {
  RESUME_BLOCK_SECTIONS,
  RESUME_EDITABLE_BLOCK_KINDS,
} from "@/lib/constants/resume-revision";
import { ResumeBlockKind } from "@/lib/enums/resume-revision";
import { toResumeBlockId } from "@/lib/helpers/resume-revision/to-resume-block-id";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeBlockAnchor,
  ResumeBlockEdit,
  ResumeDocumentBlock,
  ResumeSuggestionHighlight,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DocumentSurface = {
  blocksById: Map<string, ResumeDocumentBlock>;
  highlightsByBlockId: Map<string, ResumeSuggestionHighlight[]>;
  hoveredSuggestionId: string | null;
  focusedSuggestionId: string | null;
  editingBlockId: string | null;
  onSelectSuggestion: (suggestionId: string) => void;
  onHoverSuggestion: (suggestionId: string | null) => void;
  onBeginEdit: (blockId: string) => void;
  onCommitEdit: (edit: ResumeBlockEdit) => void;
  onCancelEdit: () => void;
};

type RevisionDocumentProps = {
  draft: ResumeRevisionDraft;
  surface: DocumentSurface;
};

type BlockSlotProps = {
  anchor: ResumeBlockAnchor;
  style: CSSProperties;
  surface: DocumentSurface;
};

type SectionProps = {
  title: string;
  children: React.ReactNode;
};

type EntryProps = {
  entryIndex: number;
  surface: DocumentSurface;
};

type LinkEntryProps = EntryProps;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NAME_STYLE: CSSProperties = {
  fontSize: RESUME_DOCUMENT_LAYOUT.nameFontSize,
  fontWeight: 700,
};

const HEADLINE_STYLE: CSSProperties = {
  fontSize: RESUME_DOCUMENT_LAYOUT.headlineFontSize,
  color: RESUME_DOCUMENT_COLORS.headline,
};

const CONTACT_STYLE: CSSProperties = {
  fontSize: RESUME_DOCUMENT_LAYOUT.contactFontSize,
  color: RESUME_DOCUMENT_COLORS.meta,
};

const SECTION_TITLE_STYLE: CSSProperties = {
  fontSize: RESUME_DOCUMENT_LAYOUT.sectionTitleFontSize,
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: RESUME_DOCUMENT_LAYOUT.sectionTitleLetterSpacing,
  borderBottom: `${RESUME_DOCUMENT_LAYOUT.sectionTitleRuleWidth}px solid ${RESUME_DOCUMENT_COLORS.rule}`,
  paddingBottom: RESUME_DOCUMENT_LAYOUT.sectionTitlePaddingBottom,
  marginBottom: RESUME_DOCUMENT_LAYOUT.sectionTitleMarginBottom,
};

const ENTRY_TITLE_STYLE: CSSProperties = {
  fontSize: RESUME_DOCUMENT_LAYOUT.entryTitleFontSize,
  fontWeight: 700,
};

const ENTRY_META_STYLE: CSSProperties = {
  fontSize: RESUME_DOCUMENT_LAYOUT.entryMetaFontSize,
  color: RESUME_DOCUMENT_COLORS.meta,
};

const BODY_STYLE: CSSProperties = {
  fontSize: RESUME_DOCUMENT_LAYOUT.bodyFontSize,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/**
 * Render one anchored block. An empty editable field still renders, as a
 * placeholder, so a freshly added entry has something to click.
 */
function BlockSlot({ anchor, style, surface }: BlockSlotProps) {
  const blockId = toResumeBlockId(anchor);
  const isEditable = RESUME_EDITABLE_BLOCK_KINDS.includes(anchor.kind);
  const block = surface.blocksById.get(blockId) ?? {
    id: blockId,
    anchor,
    section: RESUME_BLOCK_SECTIONS[anchor.kind],
    text: "",
  };
  if (block.text === "" && !isEditable) return null;

  return (
    <RevisionDocumentBlock
      block={block}
      highlights={surface.highlightsByBlockId.get(blockId) ?? []}
      hoveredSuggestionId={surface.hoveredSuggestionId}
      focusedSuggestionId={surface.focusedSuggestionId}
      isEditing={surface.editingBlockId === blockId}
      isEditable={isEditable}
      style={style}
      onSelectSuggestion={surface.onSelectSuggestion}
      onHoverSuggestion={surface.onHoverSuggestion}
      onBeginEdit={surface.onBeginEdit}
      onCommitEdit={surface.onCommitEdit}
      onCancelEdit={surface.onCancelEdit}
    />
  );
}

/** A titled, ruled band introducing one section of the resume. */
function Section({ title, children }: SectionProps) {
  return (
    <div style={{ marginTop: RESUME_DOCUMENT_LAYOUT.sectionGap }}>
      <div style={SECTION_TITLE_STYLE}>{title}</div>
      {children}
    </div>
  );
}

/** One role: its title and company, its dates, and the candidate's prose. */
function ExperienceEntry({ entryIndex, surface }: EntryProps) {
  const hasCompany = surface.blocksById.has(
    toResumeBlockId({ kind: ResumeBlockKind.ExperienceCompany, entryIndex }),
  );
  return (
    <div style={{ marginBottom: RESUME_DOCUMENT_LAYOUT.entryGap }}>
      <div className="flex items-baseline justify-between gap-2">
        <div style={ENTRY_TITLE_STYLE}>
          <BlockSlot
            anchor={{ kind: ResumeBlockKind.ExperienceRole, entryIndex }}
            style={ENTRY_TITLE_STYLE}
            surface={surface}
          />
          {hasCompany ? RESUME_DOCUMENT_ENTRY_SEPARATOR : null}
          <BlockSlot
            anchor={{ kind: ResumeBlockKind.ExperienceCompany, entryIndex }}
            style={ENTRY_TITLE_STYLE}
            surface={surface}
          />
        </div>
        <BlockSlot
          anchor={{ kind: ResumeBlockKind.ExperienceDates, entryIndex }}
          style={ENTRY_META_STYLE}
          surface={surface}
        />
      </div>
      <div style={{ marginTop: RESUME_DOCUMENT_LAYOUT.entryBodyGap }}>
        <BlockSlot
          anchor={{ kind: ResumeBlockKind.ExperienceDescription, entryIndex }}
          style={BODY_STYLE}
          surface={surface}
        />
      </div>
    </div>
  );
}

/** One project: its name, dates, prose, and the link the candidate printed. */
function ProjectEntry({ entryIndex, surface }: EntryProps) {
  return (
    <div style={{ marginBottom: RESUME_DOCUMENT_LAYOUT.entryGap }}>
      <div className="flex items-baseline justify-between gap-2">
        <BlockSlot
          anchor={{ kind: ResumeBlockKind.ProjectName, entryIndex }}
          style={ENTRY_TITLE_STYLE}
          surface={surface}
        />
        <BlockSlot
          anchor={{ kind: ResumeBlockKind.ProjectDates, entryIndex }}
          style={ENTRY_META_STYLE}
          surface={surface}
        />
      </div>
      <div style={{ marginTop: RESUME_DOCUMENT_LAYOUT.entryBodyGap }}>
        <BlockSlot
          anchor={{ kind: ResumeBlockKind.ProjectDescription, entryIndex }}
          style={BODY_STYLE}
          surface={surface}
        />
        <BlockSlot
          anchor={{ kind: ResumeBlockKind.ProjectUrl, entryIndex }}
          style={ENTRY_META_STYLE}
          surface={surface}
        />
      </div>
    </div>
  );
}

/** One certification: the credential, its issuer, when it was issued, and its link. */
function CertificationEntry({ entryIndex, surface }: EntryProps) {
  const hasIssuer = surface.blocksById.has(
    toResumeBlockId({ kind: ResumeBlockKind.CertificationIssuer, entryIndex }),
  );
  return (
    <div style={{ marginBottom: RESUME_DOCUMENT_LAYOUT.entryGap }}>
      <div className="flex items-baseline justify-between gap-2">
        <div style={ENTRY_TITLE_STYLE}>
          <BlockSlot
            anchor={{ kind: ResumeBlockKind.CertificationName, entryIndex }}
            style={ENTRY_TITLE_STYLE}
            surface={surface}
          />
          {hasIssuer ? RESUME_DOCUMENT_ENTRY_SEPARATOR : null}
          <BlockSlot
            anchor={{ kind: ResumeBlockKind.CertificationIssuer, entryIndex }}
            style={ENTRY_TITLE_STYLE}
            surface={surface}
          />
        </div>
        <BlockSlot
          anchor={{ kind: ResumeBlockKind.CertificationDate, entryIndex }}
          style={ENTRY_META_STYLE}
          surface={surface}
        />
      </div>
      <BlockSlot
        anchor={{ kind: ResumeBlockKind.CertificationUrl, entryIndex }}
        style={ENTRY_META_STYLE}
        surface={surface}
      />
    </div>
  );
}

// Links sit with the contact details rather than in a section of their own,
// matching the PDF: that is where a reader looks for them.
/** One link, printed beside the label the resume gave it. */
function LinkEntry({ entryIndex, surface }: LinkEntryProps) {
  return (
    <div className="flex items-baseline gap-1" style={CONTACT_STYLE}>
      <BlockSlot
        anchor={{ kind: ResumeBlockKind.LinkLabel, entryIndex }}
        style={CONTACT_STYLE}
        surface={surface}
      />
      <BlockSlot
        anchor={{ kind: ResumeBlockKind.LinkUrl, entryIndex }}
        style={CONTACT_STYLE}
        surface={surface}
      />
    </div>
  );
}

/** One education entry: credential, field of study, institution, and dates. */
function EducationEntry({ entryIndex, surface }: EntryProps) {
  const hasCredential = surface.blocksById.has(
    toResumeBlockId({ kind: ResumeBlockKind.EducationCredential, entryIndex }),
  );
  const hasFieldOfStudy = surface.blocksById.has(
    toResumeBlockId({ kind: ResumeBlockKind.EducationFieldOfStudy, entryIndex }),
  );
  return (
    <div style={{ marginBottom: RESUME_DOCUMENT_LAYOUT.entryGap }}>
      <div className="flex items-baseline justify-between gap-2">
        <div style={ENTRY_TITLE_STYLE}>
          <BlockSlot
            anchor={{ kind: ResumeBlockKind.EducationCredential, entryIndex }}
            style={ENTRY_TITLE_STYLE}
            surface={surface}
          />
          {hasCredential && hasFieldOfStudy
            ? RESUME_DOCUMENT_CREDENTIAL_SEPARATOR
            : null}
          <BlockSlot
            anchor={{ kind: ResumeBlockKind.EducationFieldOfStudy, entryIndex }}
            style={ENTRY_TITLE_STYLE}
            surface={surface}
          />
          {hasCredential || hasFieldOfStudy
            ? RESUME_DOCUMENT_ENTRY_SEPARATOR
            : null}
          <BlockSlot
            anchor={{ kind: ResumeBlockKind.EducationInstitution, entryIndex }}
            style={ENTRY_TITLE_STYLE}
            surface={surface}
          />
        </div>
        <BlockSlot
          anchor={{ kind: ResumeBlockKind.EducationDates, entryIndex }}
          style={ENTRY_META_STYLE}
          surface={surface}
        />
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/**
 * The candidate's resume as a live document: the same blocks the model was
 * shown, so a comment's stated position and the ink under it are one thing.
 */
export function RevisionDocument({ draft, surface }: RevisionDocumentProps) {
  return (
    <RevisionDocumentPage>
      <div>
        <BlockSlot
          anchor={{ kind: ResumeBlockKind.HeaderName, entryIndex: 0 }}
          style={NAME_STYLE}
          surface={surface}
        />
        <div style={{ marginTop: RESUME_DOCUMENT_LAYOUT.headlineGap }}>
          <BlockSlot
            anchor={{ kind: ResumeBlockKind.HeaderHeadline, entryIndex: 0 }}
            style={HEADLINE_STYLE}
            surface={surface}
          />
        </div>
        <div style={{ marginTop: RESUME_DOCUMENT_LAYOUT.contactGap }}>
          <BlockSlot
            anchor={{ kind: ResumeBlockKind.HeaderContact, entryIndex: 0 }}
            style={CONTACT_STYLE}
            surface={surface}
          />
          <div className="flex flex-wrap gap-x-4">
            {draft.links.map((_, entryIndex) => (
              <LinkEntry
                key={entryIndex}
                entryIndex={entryIndex}
                surface={surface}
              />
            ))}
          </div>
        </div>
      </div>

      {draft.summary === null ? null : (
        <Section title="Summary">
          <BlockSlot
            anchor={{ kind: ResumeBlockKind.SummaryText, entryIndex: 0 }}
            style={BODY_STYLE}
            surface={surface}
          />
        </Section>
      )}

      {draft.experiences.length > 0 ? (
        <Section title="Experience">
          {draft.experiences.map((_, entryIndex) => (
            <ExperienceEntry
              key={entryIndex}
              entryIndex={entryIndex}
              surface={surface}
            />
          ))}
        </Section>
      ) : null}

      {draft.projects.length > 0 ? (
        <Section title="Projects">
          {draft.projects.map((_, entryIndex) => (
            <ProjectEntry
              key={entryIndex}
              entryIndex={entryIndex}
              surface={surface}
            />
          ))}
        </Section>
      ) : null}

      {draft.skills.length > 0 ? (
        <Section title="Skills">
          <BlockSlot
            anchor={{ kind: ResumeBlockKind.SkillsList, entryIndex: 0 }}
            style={BODY_STYLE}
            surface={surface}
          />
        </Section>
      ) : null}

      {draft.education.length > 0 ? (
        <Section title="Education">
          {draft.education.map((_, entryIndex) => (
            <EducationEntry
              key={entryIndex}
              entryIndex={entryIndex}
              surface={surface}
            />
          ))}
        </Section>
      ) : null}

      {draft.certifications.length > 0 ? (
        <Section title="Certifications">
          {draft.certifications.map((_, entryIndex) => (
            <CertificationEntry
              key={entryIndex}
              entryIndex={entryIndex}
              surface={surface}
            />
          ))}
        </Section>
      ) : null}
    </RevisionDocumentPage>
  );
}
