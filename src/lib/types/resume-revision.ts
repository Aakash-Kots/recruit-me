import type {
  ResumeBlockKind,
  ResumeDocumentKind,
  ResumeHighlightScope,
  ResumeHighlightStatus,
  ResumeRevisionDispatchKind,
  ResumeRevisionPhase,
  ResumeRevisionSection,
  ResumeRevisionStatus,
  ResumeSuggestionSeverity,
} from "@/lib/enums/resume-revision";
import type { ResumeRevisionDraft } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Where a suggestion sits in the rendered resume: which block, which entry. */
export type ResumeBlockAnchor = {
  kind: ResumeBlockKind;
  /** 0 for blocks that appear once, such as the name or the skills line. */
  entryIndex: number;
};

/** A half-open character range within one block's text. */
export type ResumeQuoteRange = {
  start: number;
  end: number;
};

/** One addressable run of text, as the prompt, the DOM, and the resolver see it. */
export type ResumeDocumentBlock = {
  /** "experience-role#2" — the same string the model names and the DOM carries. */
  id: string;
  anchor: ResumeBlockAnchor;
  section: ResumeRevisionSection;
  text: string;
};

/** One improvement suggestion, anchored to the block it is written about. */
export type ResumeRevisionSuggestion = {
  /** Stable within one analysis, so the gutter can mark a suggestion applied. */
  id: string;
  /** Null when the suggestion is about the resume as a whole. */
  anchor: ResumeBlockAnchor | null;
  /** Null for suggestions not anchored to a single experience row. */
  resumeExperienceId: string | null;
  severity: ResumeSuggestionSeverity;
  issue: string;
  recommendation: string;
  suggestedText: string | null;
  sourceQuote: string | null;
};

/** A stored analysis: the model's overall read plus anchored suggestions. */
export type ResumeRevisionAnalysis = {
  overallAssessment: string;
  suggestions: ResumeRevisionSuggestion[];
};

/** Where one suggestion's mark is drawn, recomputed from the current draft. */
export type ResumeSuggestionHighlight = {
  suggestionId: string;
  /** Null when the anchored block no longer exists in the draft. */
  blockId: string | null;
  scope: ResumeHighlightScope;
  status: ResumeHighlightStatus;
  /** Null for a whole-block highlight, which covers the text end to end. */
  range: ResumeQuoteRange | null;
};

/** A slice of block text and every suggestion whose highlight covers it. */
export type ResumeBlockTextRun = {
  text: string;
  suggestionIds: string[];
};

/** An in-place edit committed on one block, ready to dispatch at the draft. */
export type ResumeBlockEdit = {
  anchor: ResumeBlockAnchor;
  text: string;
};

/** One comment card's measured geometry, read from the laid-out document. */
export type ResumeCommentMeasurement = {
  suggestionId: string;
  /** Distance from the document's top to its mark, or null when unanchored. */
  anchorTop: number | null;
  height: number;
};

/** Where one comment card is finally drawn, after push-down stacking. */
export type ResumeCommentPlacement = {
  suggestionId: string;
  top: number;
};

/** A suggestion already written into the draft, with the text it replaced. */
export type ResumeAppliedSuggestion = {
  suggestionId: string;
  anchor: ResumeBlockAnchor | null;
  /** What the block read before, so Undo restores it exactly. */
  previousText: string | null;
};

/** What the reducer hands the apply helper: the document plus one suggestion. */
export type ApplySuggestionToDraftInput = {
  draft: ResumeRevisionDraft;
  header: ResumeRevisionHeader;
  suggestion: ResumeRevisionSuggestion;
};

/** The outcome of applying one suggestion, ready for the reducer to store. */
export type ResumeSuggestionApplication = {
  draft: ResumeRevisionDraft;
  /** Null when nothing was written, so there is nothing to undo either. */
  applied: ResumeAppliedSuggestion | null;
};

/** The revision row as the revise page renders and rehydrates from it. */
export type ResumeRevisionSummary = {
  id: string;
  sourceResumeId: string;
  status: ResumeRevisionStatus;
  analysis: ResumeRevisionAnalysis | null;
  analyzedAt: Date | null;
  draftPayload: ResumeRevisionDraft | null;
  /** Storage key of the last rendered preview, re-signed when a URL expires. */
  draftPdfKey: string | null;
};

/** One experience entry exactly as the revise form submits it. */
export type ResumeRevisionDraftExperience =
  ResumeRevisionDraft["experiences"][number];

/** One skill entry exactly as the revise form submits it. */
export type ResumeRevisionDraftSkill = ResumeRevisionDraft["skills"][number];

/** One education entry exactly as the revise form submits it. */
export type ResumeRevisionDraftEducation =
  ResumeRevisionDraft["education"][number];

/** One project entry exactly as the revise form submits it. */
export type ResumeRevisionDraftProject = ResumeRevisionDraft["projects"][number];

/** One certification entry exactly as the revise form submits it. */
export type ResumeRevisionDraftCertification =
  ResumeRevisionDraft["certifications"][number];

/** One link entry exactly as the revise form submits it. */
export type ResumeRevisionDraftLink = ResumeRevisionDraft["links"][number];

/** An experience row as the draft seeder reads it, free of DB row types. */
export type SeedRevisionDraftExperience = {
  id: string;
  companyName: string;
  title: string;
  startedOn: Date | null;
  endedOn: Date | null;
  isCurrent: boolean;
  description: string | null;
};

/** A skill row as the draft seeder reads it. */
export type SeedRevisionDraftSkill = {
  name: string;
};

/** An education row as the draft seeder reads it. */
export type SeedRevisionDraftEducation = {
  institution: string;
  credential: string | null;
  fieldOfStudy: string | null;
  startedOn: Date | null;
  endedOn: Date | null;
};

/** A project row as the draft seeder reads it. */
export type SeedRevisionDraftProject = {
  name: string;
  description: string | null;
  url: string | null;
  startedOn: Date | null;
  endedOn: Date | null;
};

/** A certification row as the draft seeder reads it. */
export type SeedRevisionDraftCertification = {
  name: string;
  issuer: string | null;
  issuedOn: Date | null;
  credentialUrl: string | null;
};

/** A link row as the draft seeder reads it. */
export type SeedRevisionDraftLink = {
  label: string;
  url: string;
};

/** The live resume rows one revision draft is seeded from. */
export type SeedRevisionDraftInput = {
  /** The resume's own summary column, which has no child rows of its own. */
  summary: string | null;
  experiences: SeedRevisionDraftExperience[];
  skills: SeedRevisionDraftSkill[];
  education: SeedRevisionDraftEducation[];
  projects: SeedRevisionDraftProject[];
  certifications: SeedRevisionDraftCertification[];
  links: SeedRevisionDraftLink[];
};

/** How many entries each indexed section holds, so a stale anchor is dropped. */
export type ResumeSectionEntryCounts = {
  education: number;
  projects: number;
  certifications: number;
  links: number;
};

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
  | {
      kind: ResumeDocumentKind.Pdf;
      signedUrl: string;
      /** Pages the extractor counted, so the skeleton reserves the right height. */
      pageCount: number | null;
    }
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
  /** Read-only in this flow, but part of the document blocks resolve against. */
  header: ResumeRevisionHeader;
  /** Null until the first analysis (or a rehydrated draft) creates the row. */
  revisionId: string | null;
  analysis: ResumeRevisionAnalysis | null;
  draft: ResumeRevisionDraft;
  /** Suggestions written into the draft, each carrying the text it replaced. */
  appliedSuggestions: ResumeAppliedSuggestion[];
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
  | { kind: ResumeRevisionDispatchKind.BeginReview }
  | {
      kind: ResumeRevisionDispatchKind.ApplySuggestion;
      suggestion: ResumeRevisionSuggestion;
    }
  | { kind: ResumeRevisionDispatchKind.UndoSuggestion; suggestionId: string }
  | {
      kind: ResumeRevisionDispatchKind.EditBlock;
      anchor: ResumeBlockAnchor;
      text: string;
    }
  | { kind: ResumeRevisionDispatchKind.UpdateDraft; draft: ResumeRevisionDraft }
  | { kind: ResumeRevisionDispatchKind.DismissError }
  | { kind: ResumeRevisionDispatchKind.StartPreview }
  | { kind: ResumeRevisionDispatchKind.PreviewReady; previewUrl: string }
  | { kind: ResumeRevisionDispatchKind.PreviewFailed; message: string }
  | { kind: ResumeRevisionDispatchKind.BackToReview }
  | { kind: ResumeRevisionDispatchKind.StartApply }
  | { kind: ResumeRevisionDispatchKind.ApplyFailed; message: string }
  | { kind: ResumeRevisionDispatchKind.ApplySucceeded; resumeId: string };

/** Everything the analysis prompt reads: the document, block by block. */
export type ResumeAnalysisPromptInput = {
  blocks: ResumeDocumentBlock[];
  /** The raw resume text layer, or null when only structured rows exist. */
  extractedText: string | null;
};
