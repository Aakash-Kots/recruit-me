import type {
  ResumeDocumentKind,
  ResumeRevisionDispatchKind,
  ResumeRevisionPhase,
  ResumeRevisionSection,
  ResumeRevisionStatus,
  ResumeSuggestionField,
  ResumeSuggestionSeverity,
} from "@/lib/enums/resume-revision";
import type { ResumeRevisionDraft } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One improvement suggestion, grounded to the experience row it targets. */
export type ResumeRevisionSuggestion = {
  /** Stable within one analysis, so the form can mark a suggestion applied. */
  id: string;
  section: ResumeRevisionSection;
  /** Null for suggestions not anchored to a single experience row. */
  resumeExperienceId: string | null;
  field: ResumeSuggestionField;
  severity: ResumeSuggestionSeverity;
  issue: string;
  recommendation: string;
  suggestedText: string | null;
  sourceQuote: string | null;
};

/** A stored analysis: the model's overall read plus grounded suggestions. */
export type ResumeRevisionAnalysis = {
  overallAssessment: string;
  suggestions: ResumeRevisionSuggestion[];
};

/** The revision row as the revise page renders and rehydrates from it. */
export type ResumeRevisionSummary = {
  id: string;
  sourceResumeId: string;
  status: ResumeRevisionStatus;
  analysis: ResumeRevisionAnalysis | null;
  analyzedAt: Date | null;
  draftPayload: ResumeRevisionDraft | null;
};

/** One experience entry exactly as the revise form submits it. */
export type ResumeRevisionDraftExperience =
  ResumeRevisionDraft["experiences"][number];

/** One skill entry exactly as the revise form submits it. */
export type ResumeRevisionDraftSkill = ResumeRevisionDraft["skills"][number];

/** One education entry exactly as the revise form submits it. */
export type ResumeRevisionDraftEducation =
  ResumeRevisionDraft["education"][number];

/** A live experience row flattened for the pure diff, free of DB row types. */
export type RevisionSourceExperience = {
  id: string;
  companyName: string;
  title: string;
  /** A display date such as "2021-06-01", or null when the row states none. */
  startedOn: string | null;
  endedOn: string | null;
  isCurrent: boolean;
  description: string | null;
};

/** A source row the revision keeps verbatim, at its new display position. */
export type PreservedResumeExperience = {
  experienceId: string;
  displayOrder: number;
};

/** A draft entry that needs a fresh row, at its display position. */
export type ReplacedResumeExperience = {
  draft: ResumeRevisionDraftExperience;
  displayOrder: number;
};

/** What actually changed between the active resume and the draft. */
export type RevisedResumeDiff = {
  /** Ids kept, so these experiences' claims and verdicts survive the apply. */
  preservedExperiences: PreservedResumeExperience[];
  replacedExperiences: ReplacedResumeExperience[];
  /** True when normalized skill names differ, forcing skill-claim re-extraction. */
  isSkillSetChanged: boolean;
};

/** What the analyse action returns: the draft it wrote to and the analysis. */
export type ResumeRevisionAnalysisResult = {
  revisionId: string;
  analysis: ResumeRevisionAnalysis;
};

/** What an applied revision produced, and what extraction still owes it. */
export type RevisedResumeResult = {
  resumeId: string;
  /** Fresh experience rows whose claims must be extracted. */
  scopedExperienceIds: string[];
  includeSkillClaims: boolean;
};

/** Contact block rendered at the top of a generated resume PDF. */
export type ResumeRevisionHeader = {
  name: string;
  email: string;
  headline: string | null;
  location: string | null;
};

/** What the apply action returns: the resume the draft was promoted into. */
export type ResumeRevisionApplyResult = {
  resumeId: string;
};

/** What the preview action returns: a signed URL to the rendered draft PDF. */
export type ResumeRevisionPreviewResult = {
  previewUrl: string;
};

/** The source document the revise flow centers, rendered inline or as a stand-in. */
export type ResumeRevisionDocument =
  | { kind: ResumeDocumentKind.Pdf; signedUrl: string }
  | {
      kind: ResumeDocumentKind.Docx;
      filename: string;
      experienceCount: number;
      skillCount: number;
      educationCount: number;
    };

/** The revise flow's whole client state, advanced by one pure reducer. */
export type ResumeRevisionState = {
  phase: ResumeRevisionPhase;
  /** Null until the first analysis (or a rehydrated draft) creates the row. */
  revisionId: string | null;
  analysis: ResumeRevisionAnalysis | null;
  draft: ResumeRevisionDraft;
  /** Suggestions already dropped into the draft, so the list can mark them done. */
  appliedSuggestionIds: string[];
  previewUrl: string | null;
  appliedResumeId: string | null;
  errorMessage: string | null;
};

/** Everything that can change the revise flow's state. */
export type ResumeRevisionDispatch =
  | { kind: ResumeRevisionDispatchKind.StartAnalysis }
  | {
      kind: ResumeRevisionDispatchKind.AnalysisSucceeded;
      revisionId: string;
      analysis: ResumeRevisionAnalysis;
    }
  | { kind: ResumeRevisionDispatchKind.AnalysisFailed; message: string }
  | { kind: ResumeRevisionDispatchKind.BeginEditing }
  | { kind: ResumeRevisionDispatchKind.ReviewSuggestions }
  | {
      kind: ResumeRevisionDispatchKind.ApplySuggestion;
      suggestion: ResumeRevisionSuggestion;
    }
  | { kind: ResumeRevisionDispatchKind.UpdateDraft; draft: ResumeRevisionDraft }
  | { kind: ResumeRevisionDispatchKind.DismissError }
  | { kind: ResumeRevisionDispatchKind.StartPreview }
  | { kind: ResumeRevisionDispatchKind.PreviewReady; previewUrl: string }
  | { kind: ResumeRevisionDispatchKind.PreviewFailed; message: string }
  | { kind: ResumeRevisionDispatchKind.BackToEditing }
  | { kind: ResumeRevisionDispatchKind.StartApply }
  | { kind: ResumeRevisionDispatchKind.ApplyFailed; message: string }
  | { kind: ResumeRevisionDispatchKind.ApplySucceeded; resumeId: string };

/** One experience flattened for the analysis prompt, free of DB row types. */
export type ResumeAnalysisExperienceInput = {
  companyName: string;
  title: string;
  /** A display date such as "2021-06", or null when the resume states none. */
  startedOn: string | null;
  endedOn: string | null;
  isCurrent: boolean;
  description: string | null;
};

/** One education entry flattened for the analysis prompt. */
export type ResumeAnalysisEducationInput = {
  institution: string;
  credential: string | null;
  fieldOfStudy: string | null;
  startedOn: string | null;
  endedOn: string | null;
};

/** Everything the analysis prompt reads, ordered so numbers ground to rows. */
export type ResumeAnalysisPromptInput = {
  experiences: ResumeAnalysisExperienceInput[];
  skills: string[];
  education: ResumeAnalysisEducationInput[];
  /** The raw resume text layer, or null when only structured rows exist. */
  extractedText: string | null;
};
