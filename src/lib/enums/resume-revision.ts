// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Lifecycle of a revision from first analysis through replacing the resume. */
export enum ResumeRevisionStatus {
  Draft = "draft",
  Applied = "applied",
  Discarded = "discarded",
}

/** Which screen of the revise flow the candidate is on. */
export enum ResumeRevisionPhase {
  Viewing = "viewing",
  Analysing = "analysing",
  Reviewing = "reviewing",
  Previewing = "previewing",
  Applying = "applying",
  Applied = "applied",
}

/** Resume region an improvement suggestion talks about, for grouping and copy. */
export enum ResumeRevisionSection {
  Summary = "summary",
  Experience = "experience",
  Projects = "projects",
  Skills = "skills",
  Education = "education",
  Certifications = "certifications",
  Links = "links",
  General = "general",
}

/**
 * One addressable run of text in the rendered resume. The analysis model names
 * one of these directly, so a suggestion's position is stated, never inferred.
 */
export enum ResumeBlockKind {
  HeaderName = "header-name",
  HeaderHeadline = "header-headline",
  HeaderContact = "header-contact",
  ExperienceRole = "experience-role",
  ExperienceCompany = "experience-company",
  ExperienceDates = "experience-dates",
  ExperienceDescription = "experience-description",
  SkillsList = "skills-list",
  EducationCredential = "education-credential",
  EducationFieldOfStudy = "education-field-of-study",
  EducationInstitution = "education-institution",
  EducationDates = "education-dates",
  SummaryText = "summary-text",
  ProjectName = "project-name",
  ProjectDescription = "project-description",
  ProjectUrl = "project-url",
  ProjectDates = "project-dates",
  CertificationName = "certification-name",
  CertificationIssuer = "certification-issuer",
  CertificationDate = "certification-date",
  CertificationUrl = "certification-url",
  LinkLabel = "link-label",
  LinkUrl = "link-url",
}

/** Whether a highlight covers an exact quote or falls back to a whole block. */
export enum ResumeHighlightScope {
  Span = "span",
  Block = "block",
}

/** Where a suggestion stands against the draft as it currently reads. */
export enum ResumeHighlightStatus {
  Pending = "pending",
  Applied = "applied",
  Stale = "stale",
}

/** How much a suggestion matters to how the profile reads. */
export enum ResumeSuggestionSeverity {
  High = "high",
  Medium = "medium",
  Low = "low",
}

/** Whether the source document can render inline or needs a facsimile. */
export enum ResumeDocumentKind {
  Pdf = "pdf",
  Docx = "docx",
}

/** Everything that can advance the revise flow's client state. */
export enum ResumeRevisionDispatchKind {
  StartAnalysis = "start-analysis",
  AnalysisSucceeded = "analysis-succeeded",
  AnalysisFailed = "analysis-failed",
  BeginReview = "begin-review",
  ApplySuggestion = "apply-suggestion",
  UndoSuggestion = "undo-suggestion",
  EditBlock = "edit-block",
  UpdateDraft = "update-draft",
  DismissError = "dismiss-error",
  StartPreview = "start-preview",
  PreviewReady = "preview-ready",
  PreviewFailed = "preview-failed",
  BackToReview = "back-to-review",
  StartApply = "start-apply",
  ApplyFailed = "apply-failed",
  ApplySucceeded = "apply-succeeded",
}
