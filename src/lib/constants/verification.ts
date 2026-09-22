import { ClaimVerdict } from "@/lib/enums/claims";
import type { ClaimTriageSettleableVerdict } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Half of claim_evidence's unique key, so a bump builds a new generation beside
// the live verdicts. Bump for a gathering change or a rubric change alike: the
// rubric is as much a part of what produced a verdict as the evidence was.
/** Active adjudication generation. */
export const CLAIM_EVIDENCE_VERSION = 1;

// `unsupported` is excluded by design. It is the verdict reached when there was
// nothing to cite, so requiring a citation would make the model attach an
// irrelevant repository to justify silence.
/** Verdicts resting on positive evidence, where an uncited one is unusable. */
export const CLAIM_VERDICTS_REQUIRING_CITATION: readonly ClaimVerdict[] = [
  ClaimVerdict.Corroborated,
  ClaimVerdict.PartiallyCorroborated,
  ClaimVerdict.Contradicted,
];

// Never reaches a score: VERDICT_WEIGHTS[Unsupported] is 0, so this is what the
// card displays rather than anything ranking reads.
/** Confidence carried by a verdict a rule reached without asking a model. */
export const CLAIM_RULE_VERDICT_CONFIDENCE = 0.9;

// Only the two verdicts that never carry a citation: a decision model cannot cite,
// and neither can move a score, so a wrong settle loses credit but never costs any.
/** Verdicts the decision-model pre-screen may settle without adjudication. */
export const CLAIM_TRIAGE_SETTLEABLE_VERDICTS: readonly ClaimTriageSettleableVerdict[] =
  [ClaimVerdict.Unsupported, ClaimVerdict.NotVerifiable];

// High because a wrong settle is a corroboration the candidate never gets to see,
// and the saving only needs the clear cases. Re-measure with `eval:triage`.
/** Probability the pre-screen's pick must reach before it settles a claim. */
export const CLAIM_TRIAGE_SETTLE_MIN_PROBABILITY = 0.9;

// Shared by every verdict settled without a model's prose: a recruiter reads the
// rationale verbatim, and an unexplained unsupported reads as doubt.
/** Closes every settled unsupported rationale on the rubric's own rule. */
export const CLAIM_ABSENCE_NOT_PENALTY_NOTE =
  "Absence of public evidence is not evidence against the claim — most professional work is private.";

// One completion each, so an unbounded claim set is an unbounded bill.
// Verifiable claims are adjudicated before partially verifiable ones.
/** Claims one verification run adjudicates, most checkable first. */
export const CLAIM_ADJUDICATION_MAX_CLAIMS_PER_RUN = 60;

// Loading the corpus per claim read the same 100K rows sixty times over. A batch
// is one step, so this also bounds step wall time and what a replay re-pays.
/** Claims one adjudication step judges against a single corpus load. */
export const CLAIM_ADJUDICATION_CLAIMS_PER_BATCH = 5;

/** Repositories rendered into one bundle, most relevant to the subject first. */
export const CLAIM_ADJUDICATION_MAX_REPOSITORIES = 40;

/** Commits rendered as in-period exemplars, most recent first. */
export const CLAIM_EVIDENCE_MAX_SAMPLE_COMMITS = 20;

// The undercutting half of the sample. Without it the model can only ever see
// evidence that agrees with the claim, and `contradicted` becomes unreachable.
/** Commits rendered as out-of-period exemplars, most recent first. */
export const CLAIM_EVIDENCE_MAX_OUT_OF_RANGE_SAMPLE_COMMITS = 10;

/** Characters kept from each rendered commit message. */
export const CLAIM_ADJUDICATION_MESSAGE_CHAR_LIMIT = 300;

/** Terms one domain claim is decomposed into before matching. */
export const CLAIM_EVIDENCE_MAX_DOMAIN_TERMS = 6;

// Two-character tokens match far too much prose to mean anything, and the
// resulting term frequency would read as domain evidence where there is none.
/** Shortest token a domain term may be. */
export const CLAIM_EVIDENCE_MIN_TERM_LENGTH = 3;

/** Commit messages read by the domain scan before it reports truncation. */
export const CLAIM_EVIDENCE_DOMAIN_MATCH_COMMIT_LIMIT = 2_000;

// Every candidate has repositories that are a "tool" or a "service", so these
// tokens match everything and therefore distinguish nothing.
/** Subject words too generic to match a repository on. */
export const CLAIM_EVIDENCE_GENERIC_SUBJECT_TOKENS: readonly string[] = [
  "library",
  "framework",
  "tool",
  "tooling",
  "service",
  "services",
  "project",
  "platform",
  "system",
  "app",
  "application",
  "internal",
  "team",
];

/** Months of activity rendered into a seniority bundle, most recent first. */
export const CLAIM_EVIDENCE_MONTHLY_ACTIVITY_LIMIT = 36;

/** Share of a repository's history above which the candidate authored it alone. */
export const CLAIM_EVIDENCE_SOLO_AUTHOR_SHARE = 0.9;

/** Share above which the candidate is the repository's principal author. */
export const CLAIM_EVIDENCE_MAJORITY_AUTHOR_SHARE = 0.5;

/** Attempts a verification run makes before it fails. */
export const CLAIMS_VERIFY_RETRIES = 3;

// The pipeline's highest-volume LLM stage, and calls are sequential within a run,
// so this is also the ceiling on simultaneous adjudications across all
// candidates. It is what stops a backfill exhausting the provider quota.
/** Verification runs executing in parallel across all candidates. */
export const CLAIMS_VERIFY_CONCURRENCY_LIMIT = 5;

/** Verdicts rendered in the dashboard card before it reports the remainder. */
export const CLAIM_VERDICT_DISPLAY_LIMIT = 25;
