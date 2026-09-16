import { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
import { StatusTone } from "@/lib/enums/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Display copy for each claim type. */
export const CLAIM_TYPE_LABELS: Record<ClaimType, string> = {
  [ClaimType.Technology]: "Technology",
  [ClaimType.RoleSeniority]: "Role",
  [ClaimType.Ownership]: "Ownership",
  [ClaimType.Scale]: "Scale",
  [ClaimType.Outcome]: "Outcome",
  [ClaimType.Domain]: "Domain",
};

// "Unsupported" reads as an accusation, and it is the most common verdict of the
// five. The copy has to say what it means, because a candidate seeing it beside
// their own resume will otherwise read silence as doubt.
/** Display copy for each verdict. */
export const CLAIM_VERDICT_LABELS: Record<ClaimVerdict, string> = {
  [ClaimVerdict.Corroborated]: "Corroborated",
  [ClaimVerdict.PartiallyCorroborated]: "Partly corroborated",
  [ClaimVerdict.Unsupported]: "Couldn't check",
  [ClaimVerdict.Contradicted]: "Conflicts with evidence",
  [ClaimVerdict.NotVerifiable]: "Not checkable",
};

// Candidate-facing only. Recruiters see every verdict gray, so no red ever sits
// beside a stranger's name; that policy lives in the search verdict badge.
/** Colour of each verdict on a candidate's own claims. */
export const CLAIM_VERDICT_TONES: Record<ClaimVerdict, StatusTone> = {
  [ClaimVerdict.Corroborated]: StatusTone.Green,
  [ClaimVerdict.PartiallyCorroborated]: StatusTone.Gray,
  [ClaimVerdict.Unsupported]: StatusTone.Gray,
  [ClaimVerdict.Contradicted]: StatusTone.Red,
  [ClaimVerdict.NotVerifiable]: StatusTone.Gray,
};

// The label alone is not enough: "Couldn't check" is the common verdict for a
// strong senior candidate, so the sentence beside it has to locate the gap in
// our data rather than in the person.
/** What each verdict actually means, in one sentence. */
export const CLAIM_VERDICT_EXPLANATIONS: Record<ClaimVerdict, string> = {
  [ClaimVerdict.Corroborated]: "Verified from public GitHub activity.",
  [ClaimVerdict.PartiallyCorroborated]: "Partly supported by public activity.",
  [ClaimVerdict.Unsupported]: "No public data available to check this.",
  [ClaimVerdict.Contradicted]:
    "Public activity doesn't match the stated period.",
  [ClaimVerdict.NotVerifiable]: "Not checkable from code history.",
};

/**
 * Claim types no available evidence source could ever settle, whatever the model
 * says. The clamp only ever moves a claim toward not_verifiable, so a wrong
 * entry costs one claim going un-adjudicated rather than a false verdict.
 */
export const CLAIM_TYPES_NEVER_VERIFIABLE: readonly ClaimType[] = [
  ClaimType.Scale,
  ClaimType.Outcome,
];

/**
 * Experiences per extraction call. Batching amortizes the rubric, which is
 * re-sent in full every call because no OpenRouter endpoint for the extraction
 * model supports implicit prefix caching. Kept small so a dense batch cannot
 * reach the output ceiling, where truncation is a non-retriable failure.
 */
export const CLAIM_EXTRACTION_EXPERIENCES_PER_BATCH = 4;

// Nothing waits on a background extraction, and the global ceiling is not sized
// for a high-reasoning batch: each timeout re-pays for the whole completion.
/** Wall time one extraction call may take before the client gives up. */
export const CLAIM_EXTRACTION_TIMEOUT_MS = 300_000;

/** Bounds one call's output so a verbose resume cannot truncate the response. */
export const CLAIM_EXTRACTION_MAX_CLAIMS_PER_EXPERIENCE = 15;

/** Truncates a single pathological description before it reaches the model. */
export const CLAIM_SOURCE_TEXT_CHAR_LIMIT = 8_000;

/**
 * Below this share of claims surviving the grounding check, the call is treated
 * as failed rather than as a resume with little to say.
 */
export const CLAIM_GROUNDING_MIN_RETAINED_RATIO = 0.5;

/** Attempts an extraction run makes before it fails. */
export const CLAIMS_EXTRACT_RETRIES = 3;

/** Extraction runs executing in parallel across all candidates. */
export const CLAIMS_EXTRACT_CONCURRENCY_LIMIT = 5;
