import {
  Document,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import {
  RESUME_DOCUMENT_COLORS,
  RESUME_DOCUMENT_CREDENTIAL_SEPARATOR,
  RESUME_DOCUMENT_ENTRY_SEPARATOR,
  RESUME_DOCUMENT_LAYOUT,
  RESUME_DOCUMENT_SEPARATOR,
} from "@/lib/constants/resume-document";
import { ResumeBlockKind } from "@/lib/enums/resume-revision";
import { ResumePdfRenderError } from "@/lib/errors/resume-revision";
import { normalizeResumeUrl } from "@/lib/helpers/resume/normalize-resume-url";
import { formatResumeDateRange } from "@/lib/helpers/resume-revision/format-resume-date-range";
import { readDraftBlockText } from "@/lib/helpers/resume-revision/read-draft-block-text";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeRevisionDraftCertification,
  ResumeRevisionDraftEducation,
  ResumeRevisionDraftExperience,
  ResumeRevisionDraftProject,
  ResumeRevisionHeader,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RenderResumePdfInput = {
  draft: ResumeRevisionDraft;
  header: ResumeRevisionHeader;
};

type ResumePdfDocumentProps = RenderResumePdfInput;

type SectionProps = {
  title: string;
  children: React.ReactNode;
};

type ExperienceEntryProps = {
  experience: ResumeRevisionDraftExperience;
};

type EducationEntryProps = {
  entry: ResumeRevisionDraftEducation;
};

type ProjectEntryProps = {
  project: ResumeRevisionDraftProject;
};

type CertificationEntryProps = {
  certification: ResumeRevisionDraftCertification;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const styles = StyleSheet.create({
  page: {
    paddingVertical: RESUME_DOCUMENT_LAYOUT.paddingVertical,
    paddingHorizontal: RESUME_DOCUMENT_LAYOUT.paddingHorizontal,
    fontSize: RESUME_DOCUMENT_LAYOUT.bodyFontSize,
    fontFamily: "Helvetica",
    color: RESUME_DOCUMENT_COLORS.body,
    lineHeight: RESUME_DOCUMENT_LAYOUT.lineHeight,
  },
  name: {
    fontSize: RESUME_DOCUMENT_LAYOUT.nameFontSize,
    fontFamily: "Helvetica-Bold",
  },
  headline: {
    fontSize: RESUME_DOCUMENT_LAYOUT.headlineFontSize,
    color: RESUME_DOCUMENT_COLORS.headline,
    marginTop: RESUME_DOCUMENT_LAYOUT.headlineGap,
  },
  contact: {
    fontSize: RESUME_DOCUMENT_LAYOUT.contactFontSize,
    color: RESUME_DOCUMENT_COLORS.meta,
    marginTop: RESUME_DOCUMENT_LAYOUT.contactGap,
  },
  section: { marginTop: RESUME_DOCUMENT_LAYOUT.sectionGap },
  sectionTitle: {
    fontSize: RESUME_DOCUMENT_LAYOUT.sectionTitleFontSize,
    fontFamily: "Helvetica-Bold",
    textTransform: "uppercase",
    letterSpacing: RESUME_DOCUMENT_LAYOUT.sectionTitleLetterSpacing,
    borderBottomWidth: RESUME_DOCUMENT_LAYOUT.sectionTitleRuleWidth,
    borderBottomColor: RESUME_DOCUMENT_COLORS.rule,
    paddingBottom: RESUME_DOCUMENT_LAYOUT.sectionTitlePaddingBottom,
    marginBottom: RESUME_DOCUMENT_LAYOUT.sectionTitleMarginBottom,
  },
  entry: { marginBottom: RESUME_DOCUMENT_LAYOUT.entryGap },
  entryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  entryTitle: {
    fontSize: RESUME_DOCUMENT_LAYOUT.entryTitleFontSize,
    fontFamily: "Helvetica-Bold",
  },
  entryMeta: {
    fontSize: RESUME_DOCUMENT_LAYOUT.entryMetaFontSize,
    color: RESUME_DOCUMENT_COLORS.meta,
  },
  entryBody: { marginTop: RESUME_DOCUMENT_LAYOUT.entryBodyGap },
  skills: { fontSize: RESUME_DOCUMENT_LAYOUT.bodyFontSize },
  summary: { marginTop: RESUME_DOCUMENT_LAYOUT.entryBodyGap },
  entryLink: {
    fontSize: RESUME_DOCUMENT_LAYOUT.entryMetaFontSize,
    color: RESUME_DOCUMENT_COLORS.meta,
    marginTop: RESUME_DOCUMENT_LAYOUT.entryBodyGap,
  },
});

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** A titled, underlined block wrapping one resume section's entries. */
function Section({ title, children }: SectionProps) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

// Role and company are separate inline spans, not one interpolated string, so
// every block the reader comments on maps to exactly one draft field.
/** One role: title and company, its date range, and the candidate's prose. */
function ExperienceEntry({ experience }: ExperienceEntryProps) {
  const range = formatResumeDateRange(experience);
  return (
    <View style={styles.entry} wrap={false}>
      <View style={styles.entryHeader}>
        <Text style={styles.entryTitle}>
          <Text>{experience.title}</Text>
          <Text>{RESUME_DOCUMENT_ENTRY_SEPARATOR}</Text>
          <Text>{experience.companyName}</Text>
        </Text>
        {range ? <Text style={styles.entryMeta}>{range}</Text> : null}
      </View>
      {experience.description ? (
        <Text style={styles.entryBody}>{experience.description}</Text>
      ) : null}
    </View>
  );
}

/** One education entry: the credential heading and its date range. */
function EducationEntry({ entry }: EducationEntryProps) {
  const range = formatResumeDateRange(entry);
  return (
    <View style={styles.entry} wrap={false}>
      <View style={styles.entryHeader}>
        <Text style={styles.entryTitle}>
          {entry.credential ? <Text>{entry.credential}</Text> : null}
          {entry.credential && entry.fieldOfStudy ? (
            <Text>{RESUME_DOCUMENT_CREDENTIAL_SEPARATOR}</Text>
          ) : null}
          {entry.fieldOfStudy ? <Text>{entry.fieldOfStudy}</Text> : null}
          {entry.credential || entry.fieldOfStudy ? (
            <Text>{RESUME_DOCUMENT_ENTRY_SEPARATOR}</Text>
          ) : null}
          <Text>{entry.institution}</Text>
        </Text>
        {range ? <Text style={styles.entryMeta}>{range}</Text> : null}
      </View>
    </View>
  );
}

/** One project: its name, dates, link, and what the candidate wrote about it. */
function ProjectEntry({ project }: ProjectEntryProps) {
  const range = formatResumeDateRange(project);
  return (
    <View style={styles.entry} wrap={false}>
      <View style={styles.entryHeader}>
        <Text style={styles.entryTitle}>{project.name}</Text>
        {range ? <Text style={styles.entryMeta}>{range}</Text> : null}
      </View>
      {project.description ? (
        <Text style={styles.entryBody}>{project.description}</Text>
      ) : null}
      {project.url ? (
        <Link style={styles.entryLink} src={normalizeResumeUrl(project.url)}>
          {project.url}
        </Link>
      ) : null}
    </View>
  );
}

/** One certification: the credential, who issued it, and when. */
function CertificationEntry({ certification }: CertificationEntryProps) {
  return (
    <View style={styles.entry} wrap={false}>
      <View style={styles.entryHeader}>
        <Text style={styles.entryTitle}>
          <Text>{certification.name}</Text>
          {certification.issuer ? (
            <Text>{RESUME_DOCUMENT_ENTRY_SEPARATOR}</Text>
          ) : null}
          {certification.issuer ? <Text>{certification.issuer}</Text> : null}
        </Text>
        {certification.issuedOn ? (
          <Text style={styles.entryMeta}>{certification.issuedOn}</Text>
        ) : null}
      </View>
      {certification.credentialUrl ? (
        <Link
          style={styles.entryLink}
          src={normalizeResumeUrl(certification.credentialUrl)}
        >
          {certification.credentialUrl}
        </Link>
      ) : null}
    </View>
  );
}

/** A clean single-column resume laid out from the edited draft. */
function ResumePdfDocument({ draft, header }: ResumePdfDocumentProps) {
  const contact = readDraftBlockText({
    draft,
    header,
    anchor: { kind: ResumeBlockKind.HeaderContact, entryIndex: 0 },
  });
  const skills = readDraftBlockText({
    draft,
    header,
    anchor: { kind: ResumeBlockKind.SkillsList, entryIndex: 0 },
  });
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View>
          <Text style={styles.name}>{header.name}</Text>
          {header.headline ? (
            <Text style={styles.headline}>{header.headline}</Text>
          ) : null}
          {contact ? <Text style={styles.contact}>{contact}</Text> : null}
          {/* Links sit with the contact details rather than in a section of
              their own: that is where a reader looks for them. */}
          {draft.links.length > 0 ? (
            <Text style={styles.contact}>
              {draft.links.map((link, index) => (
                <Text key={index}>
                  {index > 0 ? RESUME_DOCUMENT_SEPARATOR : ""}
                  {`${link.label}: `}
                  <Link src={normalizeResumeUrl(link.url)}>{link.url}</Link>
                </Text>
              ))}
            </Text>
          ) : null}
        </View>

        {draft.summary ? (
          <Section title="Summary">
            <Text style={styles.summary}>{draft.summary}</Text>
          </Section>
        ) : null}

        {draft.experiences.length > 0 ? (
          <Section title="Experience">
            {draft.experiences.map((experience, index) => (
              <ExperienceEntry key={index} experience={experience} />
            ))}
          </Section>
        ) : null}

        {draft.projects.length > 0 ? (
          <Section title="Projects">
            {draft.projects.map((project, index) => (
              <ProjectEntry key={index} project={project} />
            ))}
          </Section>
        ) : null}

        {skills ? (
          <Section title="Skills">
            <Text style={styles.skills}>{skills}</Text>
          </Section>
        ) : null}

        {draft.education.length > 0 ? (
          <Section title="Education">
            {draft.education.map((entry, index) => (
              <EducationEntry key={index} entry={entry} />
            ))}
          </Section>
        ) : null}

        {draft.certifications.length > 0 ? (
          <Section title="Certifications">
            {draft.certifications.map((certification, index) => (
              <CertificationEntry key={index} certification={certification} />
            ))}
          </Section>
        ) : null}
      </Page>
    </Document>
  );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Render an edited draft to a PDF the candidate can preview and, once applied,
 * download as their resume. Runs only in Next server actions, never in a worker.
 */
export async function renderResumePdf(
  input: RenderResumePdfInput,
): Promise<Uint8Array> {
  try {
    return await renderToBuffer(
      <ResumePdfDocument draft={input.draft} header={input.header} />,
    );
  } catch (error) {
    throw new ResumePdfRenderError(
      error instanceof Error ? error.message : undefined,
    );
  }
}
