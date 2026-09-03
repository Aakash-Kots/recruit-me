import type { BakeoffGate } from "@/lib/enums/bakeoff";
import type { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
import type { AdjudicationFixtureRecord } from "@/lib/schemas";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type { ClaimAdjudicationSource } from "@/lib/types/claims";
import type { EvalMetricOutcome } from "@/lib/types/eval";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The loader's output is deliberately not the schema's inferred type. Dropping
// producedVerdict makes reading the incumbent's answer a compile error rather
// than a review item, and narrowing expectedVerdict off null means no grader can
// quietly write a fallback for a fixture nobody judged.
/** One fixture as grading sees it: labelled, and with no incumbent answer. */
export type AdjudicationFixture = Omit<
  AdjudicationFixtureRecord,
  "producedVerdict" | "expectedVerdict"
> & { expectedVerdict: ClaimVerdict };

// Mirrors the columns the spread rule reads rather than reusing a Drizzle row
// type, because src/lib/ must not import the schema.
/** The cheap half of one stored adjudication, enough to choose a spread from. */
export type ClaimEvidenceCandidateRow = {
  claimEvidenceId: string;
  candidateProfileId: string;
  claimType: ClaimType;
  verdict: ClaimVerdict;
};

/** One production adjudication, as the exporter hands it to the draft script. */
export type ExportedClaimEvidence = ClaimAdjudicationSource & {
  /** What the incumbent returned, which becomes the draft's labelling aid. */
  producedVerdict: ClaimVerdict;
  /** Only so the exporter can report how many people a draft actually spans. */
  candidateProfileId: string;
};

// Divided out of OpenRouter's per-million quoting, so both fields multiply
// directly against a token count.
/** One arm's live list price, as the models API reported it at dry-run time. */
export type BakeoffModelPricing = {
  modelSlug: string;
  promptUsdPerToken: number;
  completionUsdPerToken: number;
};

/** What one arm is projected to spend, before anything is spent. */
export type BakeoffCostEstimate = {
  modelSlug: string;
  fixtureCount: number;
  estimatedPromptTokens: number;
  estimatedCompletionTokens: number;
  estimatedCostUsd: number;
};

// Kept whole rather than reduced to the metrics: every number in the report is
// derived from these afterwards, so a new metric costs no new spend.
/** One arm's answer on one fixture, with its provenance and accounting. */
export type BakeoffCallResult = {
  fixtureId: string;
  modelSlug: string;
  servingModel: string;
  servingProvider: string | null;
  attemptCount: number;
  usage: OpenRouterUsage;
  verdict: ClaimVerdict;
  confidence: number;
  rationale: string;
  citedRepositoryNumbers: number[];
  citedCommitNumbers: number[];
  /** So an arm that is cheap but slow is visible rather than inferred. */
  latencyMs: number;
};

/** What the resolver and the rationale said about one answer's citations. */
export type BakeoffCitationOutcome = {
  droppedRefCount: number;
  resolvedRepositoryCount: number;
  resolvedCommitCount: number;
  /** Rows the bundle offered, which is the shotgunning denominator. */
  availableRowCount: number;
  /** Dropped numbers that would have resolved in the other namespace. */
  namespaceConfusionCount: number;
  /** True when the verdict required a citation and resolved to nothing. */
  isUncitedRequiredVerdict: boolean;
  /** True when the rationale names a token from a cited repository. */
  isRationaleGrounded: boolean;
};

// Nullable rather than absent. A fixture that threw is a measurement about the
// arm, and it must neither abort the arm nor score as a wrong verdict.
/** One fixture on one arm, or the named reason it produced no answer. */
export type BakeoffFixtureOutcome = {
  fixtureId: string;
  expectedVerdict: ClaimVerdict;
  acceptableVerdicts: ClaimVerdict[];
  call: BakeoffCallResult | null;
  /** Set when the call threw, in which case the denominators drop this fixture. */
  failureReason: string | null;
  citation: BakeoffCitationOutcome | null;
};

/** A count of produced verdict against expected verdict, over all five. */
export type BakeoffVerdictConfusion = Record<
  ClaimVerdict,
  Record<ClaimVerdict, number>
>;

/** The calibration half of an arm's numbers, computed over its answers. */
export type BakeoffCalibrationMetrics = {
  exactAccuracy: EvalMetricOutcome;
  acceptableAccuracy: EvalMetricOutcome;
  falseContradictedRate: EvalMetricOutcome;
  meanConfidenceByVerdict: Record<ClaimVerdict, EvalMetricOutcome>;
};

/** How an arm behaved across the fixtures one provider served. */
export type BakeoffProviderStratum = {
  /** Null where OpenRouter reported no provider, which is not the same as none. */
  providerSlug: string | null;
  fixtureCount: number;
  exactAccuracy: EvalMetricOutcome;
  falseContradictedRate: EvalMetricOutcome;
  // Caching is a per-endpoint property, so an arm-level total hides a provider
  // switch as a cache miss.
  /** Cached prompt tokens across this stratum; a flat zero is a miss. */
  cachedPromptTokenTotal: number;
};

/** Everything one arm produced, and every number derived from it. */
export type BakeoffArmRollup = {
  modelSlug: string;
  fixtures: BakeoffFixtureOutcome[];
  // Each an outcome rather than a number: an arm whose fixtures all threw has no
  // citation rate, and printing 0.000 would read as total failure, not as no data.
  /** Every reported check, measured or with a named reason it was not. */
  gates: Record<BakeoffGate, EvalMetricOutcome>;
  /** Hard gates this arm did not clear, named rather than counted. */
  failedHardGates: BakeoffGate[];
  confusion: BakeoffVerdictConfusion;
  meanConfidenceByVerdict: Record<ClaimVerdict, EvalMetricOutcome>;
  /** Distinct providers that served this arm, in first-seen order. */
  servingProviders: (string | null)[];
  isProviderHomogeneous: boolean;
  providerStrata: BakeoffProviderStratum[];
  estimate: BakeoffCostEstimate;
  actualCostUsd: number;
  /** Null where no call reported a cost, so a zero is never printed as a price. */
  meanCostPerFixtureUsd: number | null;
  promptTokenTotal: number;
  completionTokenTotal: number;
  cachedPromptTokenTotal: number;
  answeredCount: number;
  failedCount: number;
};

// Pinned by importing every constant rather than restating them, so a run file
// cannot describe a configuration that never ran.
/** Every tunable the run read, by name. */
export type BakeoffConstantsSnapshot = Record<string, number | string>;

/** One recorded bake-off, complete enough to read without the arms present. */
export type BakeoffRunRecord = {
  /** Stamped by the caller, since a run is not reproducible enough to derive it. */
  startedAt: string;
  arms: BakeoffArmRollup[];
  fixtureCount: number;
  /** The composition target, so a partial set reads as partial. */
  fixtureCountTarget: number;
  isBelowFixtureTarget: boolean;
  constants: BakeoffConstantsSnapshot;
  // Stored as the constraint that was asked for, never as a measurement:
  // OpenRouter reports no served quantization on a chat completion.
  /** The quantizations every call was restricted to; the served one is unknown. */
  quantizationConstraint: readonly string[];
  totalEstimatedCostUsd: number;
  totalActualCostUsd: number;
  caveats: readonly string[];
};
