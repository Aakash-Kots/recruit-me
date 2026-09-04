import type { ResumeExtractionMethod, ResumeParseStatus } from "@/lib/enums/resume";
import type { ParsedResume } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/**
 * Signals that decide whether a text layer is worth parsing. Persisted on the
 * resume row so thresholds can be re-tuned against documents that really failed.
 */
export type ResumeTextDiagnostics = {
  characterCount: number;
  /** Null for formats with no page concept, such as docx. */
  pageCount: number | null;
  charactersPerPage: number | null;
  nonPrintableRatio: number;
  vowellessTokenRatio: number;
  singleCharacterTokenRatio: number;
  wasTruncated: boolean;
};

/** A text layer plus the verdict on whether it can be parsed as-is. */
export type ResumeTextAssessment = {
  isUsable: boolean;
  diagnostics: ResumeTextDiagnostics;
};

/** Text pulled from a document by its own text layer. */
export type ExtractedResumeText = {
  text: string;
  /** Null for formats with no page concept, such as docx. */
  pageCount: number | null;
  wasTruncated: boolean;
};

/** What the browser needs to put bytes into storage itself. */
export type ResumeUploadTicket = {
  resumeId: string;
  uploadUrl: string;
};

/** The resume a candidate currently presents, as the dashboard renders it. */
export type ResumeSummary = {
  id: string;
  originalFilename: string;
  parseStatus: ResumeParseStatus;
  parseError: string | null;
  extractionMethod: ResumeExtractionMethod | null;
  /** False while a newly uploaded resume parses, when an older one is still live. */
  isActive: boolean;
  experienceCount: number;
  skillCount: number;
  educationCount: number;
  createdAt: Date;
  /** Null while claim extraction is still running for this resume. */
  claimsExtractedAt: Date | null;
};

/** A skill as the candidate wrote it, beside the key it joins evidence on. */
export type NormalizedSkill = {
  name: string;
  normalizedName: string;
};

/** Structured resume content plus which reader produced it. */
export type ParsedResumeOutcome = {
  parsed: ParsedResume;
  extractionMethod: ResumeExtractionMethod;
};

/** How many rows one parse produced, per child table. */
export type StoredResumeCounts = {
  experienceCount: number;
  skillCount: number;
  educationCount: number;
  projectCount: number;
  certificationCount: number;
  linkCount: number;
};

/** A resume row joined to the owning user, returned by the ownership gate. */
export type OwnedResume = {
  id: string;
  candidateProfileId: string;
  storageKey: string;
  contentType: string;
  byteSize: number;
};

/** A freshly signed URL for a stored resume document. */
export type ResumeDocumentUrlResult = {
  signedUrl: string;
};

/** The candidate's live resume, with the text an analysis reads from. */
export type ActiveResume = {
  id: string;
  candidateProfileId: string;
  storageKey: string;
  contentType: string;
  originalFilename: string;
  extractedText: string | null;
  /** The candidate's own opening paragraph, or null when the resume has none. */
  summaryText: string | null;
  /** Pages the extractor counted, so a viewer reserves the right height. */
  pageCount: number | null;
};
