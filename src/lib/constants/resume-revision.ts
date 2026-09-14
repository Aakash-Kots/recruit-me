import {
  ResumeBlockKind,
  ResumeRevisionSection,
  ResumeSuggestionSeverity,
} from "@/lib/enums/resume-revision";
import { StatusTone } from "@/lib/enums/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Accepts "YYYY", "YYYY-MM", or "YYYY-MM-DD" — the shape toResumeDate reads. */
export const RESUME_REVISION_DATE_PATTERN =
  /^\d{4}(?:-\d{2})?(?:-\d{2})?$/;

/** Experience entries one revision draft may hold. */
export const RESUME_REVISION_MAX_EXPERIENCES = 30;

/** Skill entries one revision draft may hold. */
export const RESUME_REVISION_MAX_SKILLS = 60;

/** Education entries one revision draft may hold. */
export const RESUME_REVISION_MAX_EDUCATION = 10;

/** Project entries one revision draft may hold. */
export const RESUME_REVISION_MAX_PROJECTS = 20;

/** Certification entries one revision draft may hold. */
export const RESUME_REVISION_MAX_CERTIFICATIONS = 20;

/** Link entries one revision draft may hold. */
export const RESUME_REVISION_MAX_LINKS = 10;

/** Ceiling for single-line draft fields: names, titles, credentials. */
export const RESUME_REVISION_MAX_FIELD_CHARACTERS = 200;

/** Ceiling for the long-form draft fields: experience and project prose. */
export const RESUME_REVISION_MAX_DESCRIPTION_CHARACTERS = 5_000;

/** Ceiling for the professional summary, a paragraph rather than a page. */
export const RESUME_REVISION_MAX_SUMMARY_CHARACTERS = 1_500;

/** Wider than a single-line field: real credential URLs run past 200 characters. */
export const RESUME_REVISION_MAX_URL_CHARACTERS = 500;

/** Analyses one candidate may run per window; each is a paid model call. */
export const RESUME_ANALYSIS_RATE_LIMIT = 5;

/** Window the analysis rate limit is measured over, in seconds. */
export const RESUME_ANALYSIS_RATE_LIMIT_WINDOW_SECONDS = 3_600;

/** Applies one candidate may run per window; each re-runs paid extraction. */
export const RESUME_REVISION_APPLY_RATE_LIMIT = 3;

/** Window the apply rate limit is measured over, in seconds. */
export const RESUME_REVISION_APPLY_RATE_LIMIT_WINDOW_SECONDS = 3_600;

/** Tighter than the client ceiling: the candidate is watching this call run. */
export const RESUME_ANALYSIS_TIMEOUT_MS = 90_000;

/** Filename stored on a resume synthesized from an applied revision draft. */
export const RESUME_REVISION_PDF_FILENAME = "revised-resume.pdf";

/** How long one sweep of the analyse overlay's scanning beam takes, in seconds. */
export const RESUME_REVISION_BEAM_DURATION_SECONDS = 2.4;

/** How long a phase-to-phase crossfade in the revise flow runs, in seconds. */
export const RESUME_REVISION_PHASE_TRANSITION_SECONDS = 0.28;

/** Display copy for each suggestion severity. */
export const RESUME_SUGGESTION_SEVERITY_LABELS: Record<
  ResumeSuggestionSeverity,
  string
> = {
  [ResumeSuggestionSeverity.High]: "High impact",
  [ResumeSuggestionSeverity.Medium]: "Worth fixing",
  [ResumeSuggestionSeverity.Low]: "Polish",
};

/** Colour of each suggestion severity; only high-impact ones ask for attention. */
export const RESUME_SUGGESTION_SEVERITY_TONES: Record<
  ResumeSuggestionSeverity,
  StatusTone
> = {
  [ResumeSuggestionSeverity.High]: StatusTone.Amber,
  [ResumeSuggestionSeverity.Medium]: StatusTone.Gray,
  [ResumeSuggestionSeverity.Low]: StatusTone.Gray,
};

/** Which section heading each block sits under, for grouping suggestion cards. */
export const RESUME_BLOCK_SECTIONS: Record<
  ResumeBlockKind,
  ResumeRevisionSection
> = {
  [ResumeBlockKind.HeaderName]: ResumeRevisionSection.General,
  [ResumeBlockKind.HeaderHeadline]: ResumeRevisionSection.General,
  [ResumeBlockKind.HeaderContact]: ResumeRevisionSection.General,
  [ResumeBlockKind.ExperienceRole]: ResumeRevisionSection.Experience,
  [ResumeBlockKind.ExperienceCompany]: ResumeRevisionSection.Experience,
  [ResumeBlockKind.ExperienceDates]: ResumeRevisionSection.Experience,
  [ResumeBlockKind.ExperienceDescription]: ResumeRevisionSection.Experience,
  [ResumeBlockKind.SkillsList]: ResumeRevisionSection.Skills,
  [ResumeBlockKind.EducationCredential]: ResumeRevisionSection.Education,
  [ResumeBlockKind.EducationFieldOfStudy]: ResumeRevisionSection.Education,
  [ResumeBlockKind.EducationInstitution]: ResumeRevisionSection.Education,
  [ResumeBlockKind.EducationDates]: ResumeRevisionSection.Education,
  [ResumeBlockKind.SummaryText]: ResumeRevisionSection.Summary,
  [ResumeBlockKind.ProjectName]: ResumeRevisionSection.Projects,
  [ResumeBlockKind.ProjectDescription]: ResumeRevisionSection.Projects,
  [ResumeBlockKind.ProjectUrl]: ResumeRevisionSection.Projects,
  [ResumeBlockKind.ProjectDates]: ResumeRevisionSection.Projects,
  [ResumeBlockKind.CertificationName]: ResumeRevisionSection.Certifications,
  [ResumeBlockKind.CertificationIssuer]: ResumeRevisionSection.Certifications,
  [ResumeBlockKind.CertificationDate]: ResumeRevisionSection.Certifications,
  [ResumeBlockKind.CertificationUrl]: ResumeRevisionSection.Certifications,
  [ResumeBlockKind.LinkLabel]: ResumeRevisionSection.Links,
  [ResumeBlockKind.LinkUrl]: ResumeRevisionSection.Links,
};

/** Block kinds numbered per entry, so their ids carry a 1-based suffix. */
export const RESUME_INDEXED_BLOCK_KINDS: readonly ResumeBlockKind[] = [
  ResumeBlockKind.ExperienceRole,
  ResumeBlockKind.ExperienceCompany,
  ResumeBlockKind.ExperienceDates,
  ResumeBlockKind.ExperienceDescription,
  ResumeBlockKind.EducationCredential,
  ResumeBlockKind.EducationFieldOfStudy,
  ResumeBlockKind.EducationInstitution,
  ResumeBlockKind.EducationDates,
  ResumeBlockKind.ProjectName,
  ResumeBlockKind.ProjectDescription,
  ResumeBlockKind.ProjectUrl,
  ResumeBlockKind.ProjectDates,
  ResumeBlockKind.CertificationName,
  ResumeBlockKind.CertificationIssuer,
  ResumeBlockKind.CertificationDate,
  ResumeBlockKind.CertificationUrl,
  ResumeBlockKind.LinkLabel,
  ResumeBlockKind.LinkUrl,
];

/**
 * Block kinds a suggestion can rewrite. Dates are structured, URLs are addresses
 * rather than prose, and the header comes from the profile, so all three are
 * edited elsewhere and never written here.
 */
export const RESUME_EDITABLE_BLOCK_KINDS: readonly ResumeBlockKind[] = [
  ResumeBlockKind.ExperienceRole,
  ResumeBlockKind.ExperienceCompany,
  ResumeBlockKind.ExperienceDescription,
  ResumeBlockKind.SkillsList,
  ResumeBlockKind.EducationCredential,
  ResumeBlockKind.EducationFieldOfStudy,
  ResumeBlockKind.EducationInstitution,
  ResumeBlockKind.SummaryText,
  ResumeBlockKind.ProjectName,
  ResumeBlockKind.ProjectDescription,
  ResumeBlockKind.CertificationName,
  ResumeBlockKind.CertificationIssuer,
  ResumeBlockKind.LinkLabel,
];

/** Human label for each block, shown on the comment card above the issue. */
export const RESUME_BLOCK_LABELS: Record<ResumeBlockKind, string> = {
  [ResumeBlockKind.HeaderName]: "Name",
  [ResumeBlockKind.HeaderHeadline]: "Headline",
  [ResumeBlockKind.HeaderContact]: "Contact details",
  [ResumeBlockKind.ExperienceRole]: "Role title",
  [ResumeBlockKind.ExperienceCompany]: "Company",
  [ResumeBlockKind.ExperienceDates]: "Dates",
  [ResumeBlockKind.ExperienceDescription]: "What you did",
  [ResumeBlockKind.SkillsList]: "Skills",
  [ResumeBlockKind.EducationCredential]: "Credential",
  [ResumeBlockKind.EducationFieldOfStudy]: "Field of study",
  [ResumeBlockKind.EducationInstitution]: "Institution",
  [ResumeBlockKind.EducationDates]: "Dates",
  [ResumeBlockKind.SummaryText]: "Summary",
  [ResumeBlockKind.ProjectName]: "Project",
  [ResumeBlockKind.ProjectDescription]: "What it does",
  [ResumeBlockKind.ProjectUrl]: "Project link",
  [ResumeBlockKind.ProjectDates]: "Dates",
  [ResumeBlockKind.CertificationName]: "Certification",
  [ResumeBlockKind.CertificationIssuer]: "Issuer",
  [ResumeBlockKind.CertificationDate]: "Issued",
  [ResumeBlockKind.CertificationUrl]: "Credential link",
  [ResumeBlockKind.LinkLabel]: "Link label",
  [ResumeBlockKind.LinkUrl]: "Link address",
};

/** Gap between stacked comment cards in the gutter, in pixels. */
export const RESUME_COMMENT_STACK_GAP = 12;

/** Head and tail token count the fuzzy quote matcher anchors on. */
export const RESUME_QUOTE_FUZZY_TOKEN_COUNT = 4;

/** A fuzzy match is rejected outside this multiple of the quote's length. */
export const RESUME_QUOTE_FUZZY_MIN_RATIO = 0.6;
export const RESUME_QUOTE_FUZZY_MAX_RATIO = 1.8;
