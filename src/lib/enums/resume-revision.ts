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
  Suggested = "suggested",
  Editing = "editing",
  Previewing = "previewing",
  Applying = "applying",
  Applied = "applied",
}

/** Resume region an improvement suggestion talks about. */
export enum ResumeRevisionSection {
  Experience = "experience",
  Skills = "skills",
  Education = "education",
  General = "general",
}

/** The specific field a suggestion proposes changing. */
export enum ResumeSuggestionField {
  Title = "title",
  Description = "description",
  Dates = "dates",
  Skills = "skills",
  Education = "education",
  Structure = "structure",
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
  BeginEditing = "begin-editing",
  ReviewSuggestions = "review-suggestions",
  ApplySuggestion = "apply-suggestion",
  UpdateDraft = "update-draft",
  DismissError = "dismiss-error",
  StartPreview = "start-preview",
  PreviewReady = "preview-ready",
  PreviewFailed = "preview-failed",
  BackToEditing = "back-to-editing",
  StartApply = "start-apply",
  ApplyFailed = "apply-failed",
  ApplySucceeded = "apply-succeeded",
}
