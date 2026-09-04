import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import { ResumePdfRenderError } from "@/lib/errors/resume-revision";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeRevisionDraftEducation,
  ResumeRevisionDraftExperience,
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

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const styles = StyleSheet.create({
  page: {
    paddingVertical: 48,
    paddingHorizontal: 56,
    fontSize: 10,
    fontFamily: "Helvetica",
    color: "#1a1a1a",
    lineHeight: 1.4,
  },
  name: { fontSize: 20, fontFamily: "Helvetica-Bold" },
  headline: { fontSize: 11, color: "#444444", marginTop: 2 },
  contact: { fontSize: 9, color: "#666666", marginTop: 4 },
  section: { marginTop: 18 },
  sectionTitle: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    textTransform: "uppercase",
    letterSpacing: 1,
    borderBottomWidth: 1,
    borderBottomColor: "#cccccc",
    paddingBottom: 3,
    marginBottom: 8,
  },
  entry: { marginBottom: 10 },
  entryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  entryTitle: { fontSize: 10.5, fontFamily: "Helvetica-Bold" },
  entryMeta: { fontSize: 9, color: "#666666" },
  entryBody: { marginTop: 2 },
  skills: { fontSize: 10 },
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Join a start and end into one range, reading a current role as "Present". */
function formatDateRange(
  start: string | null,
  end: string | null,
  isCurrent = false,
): string | null {
  const resolvedEnd = isCurrent ? "Present" : end;
  if (start && resolvedEnd) return `${start} – ${resolvedEnd}`;
  return start ?? resolvedEnd;
}

/** A titled, underlined block wrapping one resume section's entries. */
function Section({ title, children }: SectionProps) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

/** One role: title and company, its date range, and the candidate's prose. */
function ExperienceEntry({ experience }: ExperienceEntryProps) {
  const range = formatDateRange(
    experience.startedOn,
    experience.endedOn,
    experience.isCurrent,
  );
  return (
    <View style={styles.entry} wrap={false}>
      <View style={styles.entryHeader}>
        <Text style={styles.entryTitle}>
          {experience.title} — {experience.companyName}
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
  const credential = [entry.credential, entry.fieldOfStudy]
    .filter((part) => part !== null)
    .join(", ");
  const range = formatDateRange(entry.startedOn, entry.endedOn);
  return (
    <View style={styles.entry} wrap={false}>
      <View style={styles.entryHeader}>
        <Text style={styles.entryTitle}>
          {credential ? `${credential} — ${entry.institution}` : entry.institution}
        </Text>
        {range ? <Text style={styles.entryMeta}>{range}</Text> : null}
      </View>
    </View>
  );
}

/** A clean single-column resume laid out from the edited draft. */
function ResumePdfDocument({ draft, header }: ResumePdfDocumentProps) {
  const contact = [header.email, header.location]
    .filter((part) => part !== null && part !== "")
    .join("  ·  ");
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View>
          <Text style={styles.name}>{header.name}</Text>
          {header.headline ? (
            <Text style={styles.headline}>{header.headline}</Text>
          ) : null}
          {contact ? <Text style={styles.contact}>{contact}</Text> : null}
        </View>

        {draft.experiences.length > 0 ? (
          <Section title="Experience">
            {draft.experiences.map((experience, index) => (
              <ExperienceEntry key={index} experience={experience} />
            ))}
          </Section>
        ) : null}

        {draft.skills.length > 0 ? (
          <Section title="Skills">
            <Text style={styles.skills}>
              {draft.skills.map((skill) => skill.name).join("  ·  ")}
            </Text>
          </Section>
        ) : null}

        {draft.education.length > 0 ? (
          <Section title="Education">
            {draft.education.map((entry, index) => (
              <EducationEntry key={index} entry={entry} />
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
