import { BakeoffGate } from "@/lib/enums/bakeoff";
import { ClaimVerdict } from "@/lib/enums/claims";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Adjudication is 82% of the ingestion bill and the only stage where model
// choice moves the number, so these span the price range worth paying to test.
/** The models compared, incumbent first. */
export const BAKEOFF_ARMS: readonly string[] = [
  "moonshotai/kimi-k3",
  "deepseek/deepseek-v4-pro-0813",
  "z-ai/glm-5.3",
  "z-ai/glm-5.3-flash",
];

// One hallucinated ordinal in twenty is a verdict dropped per twenty claims in
// production. Stricter than this fails every arm on one bad fixture.
/** Share of answers whose citations must all resolve. */
export const BAKEOFF_CITATION_VALIDITY_MIN_RATE = 0.95;

// A bundle renders up to CLAIM_ADJUDICATION_MAX_REPOSITORIES rows; citing three
// quarters of them means the model did not select, it enumerated.
/** Cited share of the offered rows above which an answer is shotgunning. */
export const BAKEOFF_CITATION_SHOTGUN_SHARE = 0.75;

// The metric with real human cost. At twenty claims a candidate this is one
// false contradiction per two and a half people, which is already the ceiling.
/** Share of gradeable answers that may wrongly contradict a claim. */
export const BAKEOFF_FALSE_CONTRADICTED_MAX_RATE = 0.02;

// Advisory, never asserted. It is the denominator the report prints against, so
// a partial set reads as partial rather than as authoritative.
/** Fixtures a full graded set should hold. */
export const BAKEOFF_FIXTURE_COUNT_TARGET = 40;

// Below the prose average on purpose: these prompts are dense with tags, slugs
// and digits, all of which tokenize worse, and over-estimating is the safe way
// to be wrong about a spend ceiling.
/** Characters assumed per token when costing a run without a tokenizer. */
export const BAKEOFF_CHARACTERS_PER_TOKEN = 3.5;

// Dominated by ReasoningEffort.High reasoning tokens, which bill as output; the
// visible JSON verdict is a couple of hundred tokens of it.
/** Output tokens assumed per adjudication when estimating. */
export const BAKEOFF_ESTIMATED_COMPLETION_TOKENS = 3_000;

// Clears the expected few dollars for four arms with room for a price move,
// while still catching a fat-fingered slug or a fixture file that grew tenfold.
/** Estimated spend above which a run refuses to start. */
export const BAKEOFF_MAX_ESTIMATED_COST_USD = 10;

// Checked per fixture rather than per arm: on a four-arm run a per-arm check is
// not mid-run, and the overrun it exists to catch has already been paid.
/** Multiple of the estimate at which a running arm aborts. */
export const BAKEOFF_ACTUAL_COST_ABORT_MULTIPLE = 2;

/** The checks that decide whether an arm passed, rather than describing it. */
export const BAKEOFF_HARD_GATES: readonly BakeoffGate[] = [
  BakeoffGate.OrdinalRangeValidity,
  BakeoffGate.UncitedRequiredVerdict,
  BakeoffGate.FalseContradicted,
];

// The comparison table iterates this, so a gate added to the enum and forgotten
// here is a check that runs and is never shown.
/** Every check the report prints, in the order it prints them. */
export const BAKEOFF_REPORTED_GATES: readonly BakeoffGate[] = [
  BakeoffGate.OrdinalRangeValidity,
  BakeoffGate.UncitedRequiredVerdict,
  BakeoffGate.FalseContradicted,
  BakeoffGate.ExactAccuracy,
  BakeoffGate.AcceptableAccuracy,
  BakeoffGate.FirstAttemptCitation,
  BakeoffGate.RationaleGrounding,
  BakeoffGate.CitationShotgunning,
  BakeoffGate.NamespaceConfusion,
];

// Fixed here rather than read off the enum: the matrix needs a stable row and
// column order, and declaration order is not a contract.
/** Verdicts forming both axes of the confusion matrix, in rubric order. */
export const BAKEOFF_CONFUSION_VERDICTS: readonly ClaimVerdict[] = [
  ClaimVerdict.Corroborated,
  ClaimVerdict.PartiallyCorroborated,
  ClaimVerdict.Unsupported,
  ClaimVerdict.Contradicted,
  ClaimVerdict.NotVerifiable,
];

// Matches CLAIM_EVIDENCE_MIN_TERM_LENGTH: a two-character fragment of an owner
// name matches ordinary prose and would ground every rationale.
/** Shortest repository-name fragment a rationale can be grounded on. */
export const BAKEOFF_RATIONALE_MIN_TOKEN_LENGTH = 3;

// Recorded in every run file, so a reader comparing two arms cannot silently
// assume a guarantee the run never had.
/** Caveats that apply to every run this harness writes. */
export const BAKEOFF_RUN_CAVEATS = [
  "The served quantization is unknown. OPENROUTER_PROVIDER_PREFERENCES.quantizations constrains it to bf16, fp16 or fp8; OpenRouter does not report which was served on a chat completion.",
  "An arm marked degraded was served by more than one provider. Its numbers describe a mixture and must not be read against a homogeneous arm.",
  "Actual cost is what OpenRouter reported per call. The dry-run estimate uses list price, a characters-per-token divisor and no cache discount, so the two will not match.",
  "Unsupported verdicts are exempt from citation and are excluded from every citation denominator.",
] as const;

// Shared rather than file-local, unlike the golden-query path: this file has two
// readers, and a repo-root-relative string duplicated across scripts drifts.
/** The checked-in graded fixture set, relative to the repo root. */
export const BAKEOFF_FIXTURES_PATH = "scripts/eval/adjudication-fixtures.json";

/** Prefix of a draft the exporter writes, which is never the graded set. */
export const BAKEOFF_DRAFT_FILE_PREFIX = "adjudication-fixtures-draft";

/** Prints the cost estimate and spends nothing, which is also the default. */
export const BAKEOFF_DRY_RUN_FLAG = "--dry-run";

/** Required before a run spends money; its absence is the safety. */
export const BAKEOFF_CONFIRM_FLAG = "--confirm";

/** Caps a smoke run at the first n fixtures, in file order. */
export const BAKEOFF_FIXTURES_FLAG = "--fixtures";

/** Restricts a run to one arm, named by its slug in BAKEOFF_ARMS. */
export const BAKEOFF_ARM_FLAG = "--arm";

/** Caps how many fixtures the exporter drafts in one pass. */
export const BAKEOFF_LIMIT_FLAG = "--limit";

// A set drawn from three people measures those three people. The cap spreads an
// export across candidates before it spreads it across anything else.
/** Fixtures one candidate may contribute to an exported draft. */
export const BAKEOFF_FIXTURE_MAX_PER_CANDIDATE = 3;

// Rejected before the liveness lookup, so a `:free` slug that is genuinely live
// still fails: it routes differently, which makes it a different experiment.
/** Slug suffixes that would silently change what the run measures. */
export const BAKEOFF_REJECTED_ARM_SUFFIXES: readonly string[] = [
  ":batch",
  ":free",
];
