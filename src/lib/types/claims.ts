import type { ClaimType, ClaimVerifiability } from "@/lib/enums/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/**
 * One experience prepared for extraction. `sourceText` is both what the model
 * is shown and what its quotes are checked against, so the two cannot diverge.
 */
export type ClaimExtractionExperience = {
  id: string;
  sourceText: string;
  assertedFrom: Date | null;
  assertedUntil: Date | null;
  isCurrent: boolean;
};

/** A model claim mapped onto its source experience, before it is written. */
export type ResolvedClaim = {
  /** Null for claims read off the skills section rather than a specific role. */
  resumeExperienceId: string | null;
  claimType: ClaimType;
  verifiability: ClaimVerifiability;
  statement: string;
  subject: string;
  normalizedSubject: string;
  sourceQuote: string;
  assertedFrom: Date | null;
  assertedUntil: Date | null;
  isCurrent: boolean;
};

/** Claims to check, beside the text each one must have quoted from. */
export type ClaimGroundingInput = {
  claims: ResolvedClaim[];
  sourceTextByExperienceId: Record<string, string>;
};

/** Claims whose quotes appear in their source, beside how many did not. */
export type ClaimGroundingOutcome = {
  claims: ResolvedClaim[];
  droppedCount: number;
};

/** How many claims one extraction step wrote, beside what it discarded. */
export type StoredClaimCounts = {
  claimCount: number;
  droppedCount: number;
};
