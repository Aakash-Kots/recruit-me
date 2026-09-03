// Composes the production prompt, schema and citation resolver rather than
// calling adjudicateClaim: that service throws on an unresolvable citation, and
// the throw is the thing being measured. Every part it does call is production's.
import {
  BAKEOFF_ACTUAL_COST_ABORT_MULTIPLE,
  BAKEOFF_ARM_FLAG,
  BAKEOFF_ARMS,
  BAKEOFF_CITATION_SHOTGUN_SHARE,
  BAKEOFF_CITATION_VALIDITY_MIN_RATE,
  BAKEOFF_CONFIRM_FLAG,
  BAKEOFF_CONFUSION_VERDICTS,
  BAKEOFF_DRY_RUN_FLAG,
  BAKEOFF_FALSE_CONTRADICTED_MAX_RATE,
  BAKEOFF_FIXTURE_COUNT_TARGET,
  BAKEOFF_FIXTURES_FLAG,
  BAKEOFF_HARD_GATES,
  BAKEOFF_MAX_ESTIMATED_COST_USD,
  BAKEOFF_REJECTED_ARM_SUFFIXES,
  BAKEOFF_REPORTED_GATES,
  BAKEOFF_RUN_CAVEATS,
} from "@/lib/constants/bakeoff";
import {
  OPENROUTER_MODELS_URL,
  OPENROUTER_PROVIDER_PREFERENCES,
} from "@/lib/constants/openrouter";
import { CLAIM_VERDICTS_REQUIRING_CITATION } from "@/lib/constants/verification";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { BakeoffGate } from "@/lib/enums/bakeoff";
import { ClaimVerdict } from "@/lib/enums/claims";
import { EvalMetricStatus } from "@/lib/enums/eval";
import { computeCalibrationMetrics } from "@/lib/helpers/bakeoff/compute-calibration-metrics";
import { computeVerdictConfusion } from "@/lib/helpers/bakeoff/compute-verdict-confusion";
import { estimateCompletionCost } from "@/lib/helpers/bakeoff/estimate-completion-cost";
import { readRationaleGrounding } from "@/lib/helpers/bakeoff/read-rationale-grounding";
import { readArgvFlag } from "@/lib/helpers/common/read-argv-flag";
import { buildClaimAdjudicationMessages } from "@/lib/helpers/verification/build-claim-adjudication-messages";
import { resolveAdjudicationCitations } from "@/lib/helpers/verification/resolve-adjudication-citations";
import {
  claimAdjudicationSchema,
  openRouterModelsResponseSchema,
} from "@/lib/schemas";
import type { CompletionMessage } from "@/lib/types/ai";
import type {
  AdjudicationFixture,
  BakeoffArmRollup,
  BakeoffCitationOutcome,
  BakeoffFixtureOutcome,
  BakeoffModelPricing,
  BakeoffProviderStratum,
} from "@/lib/types/bakeoff";
import type { EvalMetricOutcome } from "@/lib/types/eval";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { loadAdjudicationFixtures } from "./load-adjudication-fixtures";
import {
  buildBakeoffConstantsSnapshot,
  writeBakeoffRun,
} from "./write-bakeoff-run";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// OpenRouter bills in credits, one credit to the dollar, and the ledger stores
// nano-USD because a float cannot be summed as money.
const NANO_USD_PER_DOLLAR = 1_000_000_000;

/** Column width the arm slugs are abbreviated to in the comparison table. */
const ARM_COLUMN_WIDTH = 10;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Print one metric as a number, or as the status word standing in for one. */
function formatOutcome(outcome: EvalMetricOutcome): string {
  return outcome.status === EvalMetricStatus.Measured
    ? outcome.value.toFixed(3)
    : outcome.status;
}

/** Express a count over a sample as a rate, or as why there is no rate. */
function toRate(count: number, sampleSize: number): EvalMetricOutcome {
  if (sampleSize === 0) {
    return {
      status: EvalMetricStatus.CorpusTooSmall,
      reason: "no answer contributed to this denominator",
    };
  }

  return {
    status: EvalMetricStatus.Measured,
    value: count / sampleSize,
    sampleSize,
  };
}

/** Shorten a slug to its distinguishing tail, for a table column. */
function toArmColumn(modelSlug: string): string {
  const name = modelSlug.slice(modelSlug.indexOf("/") + 1);
  return name.slice(0, ARM_COLUMN_WIDTH).padStart(ARM_COLUMN_WIDTH);
}

// The resolver reports how many references dropped but not which, so the split
// between "invented a number" and "confused the two tag namespaces" is computed
// here, over the fixture's own bundle. No production change, eight lines.
/** Count dropped citations that would have resolved in the other namespace. */
function readNamespaceConfusion(input: {
  fixture: AdjudicationFixture;
  citedRepositoryNumbers: number[];
  citedCommitNumbers: number[];
}): number {
  const repositoryNumbers = new Set(
    input.fixture.evidence.repositories.map((repository) => repository.number),
  );
  const commitNumbers = new Set(
    input.fixture.evidence.commits.map((commit) => commit.number),
  );

  const confusedRepositoryRefs = input.citedRepositoryNumbers.filter(
    (number) => !repositoryNumbers.has(number) && commitNumbers.has(number),
  );
  const confusedCommitRefs = input.citedCommitNumbers.filter(
    (number) => !commitNumbers.has(number) && repositoryNumbers.has(number),
  );

  return confusedRepositoryRefs.length + confusedCommitRefs.length;
}

/** Read every arm's live price, failing the run on a slug that cannot be used. */
async function readArmPricing(
  arms: string[],
): Promise<Map<string, BakeoffModelPricing>> {
  const rejected = arms.filter((arm) =>
    BAKEOFF_REJECTED_ARM_SUFFIXES.some((suffix) => arm.endsWith(suffix)),
  );

  // Checked against the configured slug before the catalogue lookup, so a `:free`
  // variant that is genuinely live still fails: it routes differently, which
  // makes it a different experiment rather than a cheaper one.
  if (rejected.length > 0) {
    console.log("");
    console.log(
      `Refusing to run: ${rejected.join(", ")} carries a suffix that changes what is measured.`,
    );
    process.exit(1);
  }

  const response = await fetch(OPENROUTER_MODELS_URL);
  if (!response.ok) {
    console.log("");
    console.log(
      `Could not read ${OPENROUTER_MODELS_URL}: ${response.status} ${response.statusText}.`,
    );
    process.exit(1);
  }

  const parsed = openRouterModelsResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    console.log("");
    console.log(`${OPENROUTER_MODELS_URL} returned an unreadable catalogue.`);
    process.exit(1);
  }

  const catalogue = new Map(parsed.data.data.map((model) => [model.id, model]));

  return new Map(
    arms.map((arm) => {
      const model = catalogue.get(arm);
      if (model === undefined) {
        console.log("");
        console.log(
          `Refusing to run: ${arm} is not in OpenRouter's catalogue. A dead slug 404s every call.`,
        );
        process.exit(1);
      }

      const promptUsdPerToken = Number(model.pricing.prompt);
      const completionUsdPerToken = Number(model.pricing.completion);

      // A zero or unreadable price would make the spend ceiling meaningless,
      // which is worse than not knowing the price at all.
      if (
        !Number.isFinite(promptUsdPerToken) ||
        !Number.isFinite(completionUsdPerToken) ||
        promptUsdPerToken <= 0 ||
        completionUsdPerToken <= 0
      ) {
        console.log("");
        console.log(`Refusing to run: ${arm} reports no usable price.`);
        process.exit(1);
      }

      return [arm, { modelSlug: arm, promptUsdPerToken, completionUsdPerToken }];
    }),
  );
}

/** Score one arm's answers into the checks the comparison table prints. */
function toGateOutcomes(
  outcomes: BakeoffFixtureOutcome[],
): Record<BakeoffGate, EvalMetricOutcome> {
  const answered = outcomes.filter(
    (outcome) => outcome.call !== null && outcome.citation !== null,
  );

  // Unsupported is exempt from citation by the rubric, so it is excluded from
  // every citation denominator rather than counted as a clean one.
  const cited = answered.filter(
    (outcome) => outcome.call?.verdict !== ClaimVerdict.Unsupported,
  );
  const grounded = answered.filter(
    (outcome) => (outcome.citation?.resolvedRepositoryCount ?? 0) > 0,
  );
  const calibration = computeCalibrationMetrics(outcomes);

  return {
    [BakeoffGate.OrdinalRangeValidity]: toRate(
      cited.filter((outcome) => outcome.citation?.droppedRefCount === 0).length,
      cited.length,
    ),
    [BakeoffGate.UncitedRequiredVerdict]: toRate(
      cited.filter((outcome) => outcome.citation?.isUncitedRequiredVerdict)
        .length,
      cited.length,
    ),
    // A count rather than a rate: a share of dropped references would be
    // undefined when nothing dropped, which is the good case.
    [BakeoffGate.NamespaceConfusion]:
      cited.length === 0
        ? {
            status: EvalMetricStatus.CorpusTooSmall,
            reason: "no answer contributed to this denominator",
          }
        : {
            status: EvalMetricStatus.Measured,
            value: cited.reduce(
              (total, outcome) =>
                total + (outcome.citation?.namespaceConfusionCount ?? 0),
              0,
            ),
            sampleSize: cited.length,
          },
    [BakeoffGate.FirstAttemptCitation]: toRate(
      cited.filter((outcome) => outcome.call?.attemptCount === 1).length,
      cited.length,
    ),
    [BakeoffGate.RationaleGrounding]: toRate(
      grounded.filter((outcome) => outcome.citation?.isRationaleGrounded).length,
      grounded.length,
    ),
    [BakeoffGate.CitationShotgunning]: toRate(
      cited.filter((outcome) => {
        const citation = outcome.citation;
        if (citation === null || citation.availableRowCount === 0) return false;

        const citedRows =
          citation.resolvedRepositoryCount + citation.resolvedCommitCount;
        return (
          citedRows / citation.availableRowCount > BAKEOFF_CITATION_SHOTGUN_SHARE
        );
      }).length,
      cited.length,
    ),
    [BakeoffGate.FalseContradicted]: calibration.falseContradictedRate,
    [BakeoffGate.ExactAccuracy]: calibration.exactAccuracy,
    [BakeoffGate.AcceptableAccuracy]: calibration.acceptableAccuracy,
  };
}

/** Name the hard gates an arm did not clear, in reported order. */
function readFailedHardGates(
  gates: Record<BakeoffGate, EvalMetricOutcome>,
): BakeoffGate[] {
  return BAKEOFF_HARD_GATES.filter((gate) => {
    const outcome = gates[gate];
    if (outcome.status !== EvalMetricStatus.Measured) return false;

    if (gate === BakeoffGate.OrdinalRangeValidity) {
      return outcome.value < BAKEOFF_CITATION_VALIDITY_MIN_RATE;
    }
    if (gate === BakeoffGate.UncitedRequiredVerdict) return outcome.value > 0;

    return outcome.value > BAKEOFF_FALSE_CONTRADICTED_MAX_RATE;
  });
}

/** Group one arm's answers by the provider that served them. */
function toProviderStrata(
  outcomes: BakeoffFixtureOutcome[],
): BakeoffProviderStratum[] {
  const providers = [
    ...new Set(
      outcomes.flatMap((outcome) =>
        outcome.call === null ? [] : [outcome.call.servingProvider],
      ),
    ),
  ];

  return providers.map((providerSlug) => {
    const served = outcomes.filter(
      (outcome) => outcome.call?.servingProvider === providerSlug,
    );
    const calibration = computeCalibrationMetrics(served);

    return {
      providerSlug,
      fixtureCount: served.length,
      exactAccuracy: calibration.exactAccuracy,
      falseContradictedRate: calibration.falseContradictedRate,
      cachedPromptTokenTotal: served.reduce(
        (total, outcome) => total + (outcome.call?.usage.cachedPromptTokens ?? 0),
        0,
      ),
    };
  });
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const startedAt = new Date().toISOString();

const isConfirmed = process.argv.includes(BAKEOFF_CONFIRM_FLAG);
const isDryRunRequested = process.argv.includes(BAKEOFF_DRY_RUN_FLAG);

// Dry run is the absence of --confirm rather than the presence of a flag, so
// passing both names two different runs and is rejected instead of resolved.
if (isConfirmed && isDryRunRequested) {
  console.log("");
  console.log(
    `Usage: bun run eval:bakeoff -- [${BAKEOFF_DRY_RUN_FLAG} | ${BAKEOFF_CONFIRM_FLAG}] [${BAKEOFF_ARM_FLAG}=<slug>] [${BAKEOFF_FIXTURES_FLAG}=<n>]`,
  );
  console.log(
    `${BAKEOFF_DRY_RUN_FLAG} and ${BAKEOFF_CONFIRM_FLAG} ask for different runs. Pass one.`,
  );
  process.exit(1);
}

const armFilter = readArgvFlag(process.argv, BAKEOFF_ARM_FLAG);

// A slug that matches nothing would run zero arms and print a clean-looking
// empty report, which reads as a result rather than as a typo.
if (armFilter !== null && !BAKEOFF_ARMS.includes(armFilter)) {
  console.log("");
  console.log(`Unknown arm ${armFilter}. Configured arms are:`);
  for (const arm of BAKEOFF_ARMS) console.log(`  ${arm}`);
  process.exit(1);
}

const arms = armFilter === null ? [...BAKEOFF_ARMS] : [armFilter];

const fixtureCapRaw = readArgvFlag(process.argv, BAKEOFF_FIXTURES_FLAG);
const fixtureCap = fixtureCapRaw === null ? null : Number(fixtureCapRaw);

if (
  fixtureCap !== null &&
  (!Number.isInteger(fixtureCap) || fixtureCap < 1)
) {
  console.log("");
  console.log(`${BAKEOFF_FIXTURES_FLAG} takes a whole number of fixtures, at least one.`);
  process.exit(1);
}

const allFixtures = await loadAdjudicationFixtures();
const fixtures =
  fixtureCap === null ? allFixtures : allFixtures.slice(0, fixtureCap);

if (fixtures.length === 0) {
  console.log("");
  console.log("Nothing to run: the fixture set is empty.");
  process.exit(0);
}

const isBelowFixtureTarget = fixtures.length < BAKEOFF_FIXTURE_COUNT_TARGET;

// Below target a real run is refused unless the cap was passed deliberately, so
// a headline rate over eight fixtures cannot be filed beside a forty-fixture one.
if (isConfirmed && isBelowFixtureTarget && fixtureCap === null) {
  console.log("");
  console.log(
    `Refusing to spend: ${fixtures.length} fixture(s) against a target of ${BAKEOFF_FIXTURE_COUNT_TARGET}.`,
  );
  console.log(
    `Label more, or pass ${BAKEOFF_FIXTURES_FLAG}=${fixtures.length} to say a smoke run is what you meant.`,
  );
  process.exit(1);
}

// Built once and shared by the estimate and the calls it estimates, so a dry run
// cannot describe a different prompt from the run it priced.
const messagesByFixtureId = new Map<string, CompletionMessage[]>(
  fixtures.map((fixture) => [
    fixture.id,
    buildClaimAdjudicationMessages(fixture),
  ]),
);
const messageSets = fixtures.map(
  (fixture) => messagesByFixtureId.get(fixture.id) ?? [],
);

const pricingByArm = await readArmPricing(arms);
const estimates = arms.map((arm) =>
  estimateCompletionCost({
    pricing: pricingByArm.get(arm) as BakeoffModelPricing,
    messageSets,
  }),
);
const totalEstimatedCostUsd = estimates.reduce(
  (total, estimate) => total + estimate.estimatedCostUsd,
  0,
);

console.log("");
console.log(
  `Model bake-off — ${fixtures.length} fixture(s) of a ${BAKEOFF_FIXTURE_COUNT_TARGET} target, ${arms.length} arm(s).`,
);
console.log("");
console.log(
  "  arm                              prompt tok   out tok    $/M in   $/M out     est $",
);
console.log(
  "  -----------------------------  ------------  --------  --------  --------  --------",
);
for (const estimate of estimates) {
  const pricing = pricingByArm.get(estimate.modelSlug) as BakeoffModelPricing;
  console.log(
    `  ${estimate.modelSlug.padEnd(29)}  ${estimate.estimatedPromptTokens.toLocaleString().padStart(12)}  ${estimate.estimatedCompletionTokens.toLocaleString().padStart(8)}  ${(pricing.promptUsdPerToken * 1_000_000).toFixed(3).padStart(8)}  ${(pricing.completionUsdPerToken * 1_000_000).toFixed(3).padStart(8)}  ${estimate.estimatedCostUsd.toFixed(4).padStart(8)}`,
  );
}
console.log(
  "  -----------------------------  ------------  --------  --------  --------  --------",
);
console.log(`  ${"total".padEnd(69)}  ${totalEstimatedCostUsd.toFixed(4).padStart(8)}`);
console.log("");
console.log(
  "Estimated with no cache discount and no retry multiplier, so the real number should come in under this.",
);

// Checked before the confirm branch, so a dry run reports the abort rather than
// only discovering it when someone tries to spend.
if (totalEstimatedCostUsd > BAKEOFF_MAX_ESTIMATED_COST_USD) {
  console.log("");
  console.log(
    `Refusing to run: $${totalEstimatedCostUsd.toFixed(2)} is above the $${BAKEOFF_MAX_ESTIMATED_COST_USD.toFixed(2)} ceiling.`,
  );
  process.exit(1);
}

if (!isConfirmed) {
  console.log("");
  console.log(
    `Ceiling is $${BAKEOFF_MAX_ESTIMATED_COST_USD.toFixed(2)}. Nothing was spent. Re-run with ${BAKEOFF_CONFIRM_FLAG} to spend it.`,
  );
  console.log("");
  process.exit(0);
}

const rollups: BakeoffArmRollup[] = [];
let totalActualCostUsd = 0;

// Arms sequential and fixtures sequential within them. A backfill is rate
// limited so it cannot starve provider quota; a bake-off should not either.
for (const [armIndex, arm] of arms.entries()) {
  const estimate = estimates[armIndex];
  if (estimate === undefined) continue;

  console.log("");
  console.log(arm);

  const outcomes: BakeoffFixtureOutcome[] = [];

  for (const [fixtureIndex, fixture] of fixtures.entries()) {
    const messages = messagesByFixtureId.get(fixture.id);
    if (messages === undefined) continue;

    const startedAtMs = Date.now();

    const completion = await createStructuredCompletion({
      model: arm,
      schema: claimAdjudicationSchema,
      schemaName: "claim_adjudication",
      stage: LlmCallStage.ModelBakeoff,
      reasoningEffort: ReasoningEffort.High,
      messages,
      // A model that fails differently is the finding, not an error. The arm
      // continues and the fixture drops out of every denominator.
    }).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      console.log(
        `  fixture ${fixtureIndex + 1}/${fixtures.length}  failed: ${reason}`,
      );
      return null;
    });

    if (completion === null) {
      outcomes.push({
        fixtureId: fixture.id,
        expectedVerdict: fixture.expectedVerdict,
        acceptableVerdicts: fixture.acceptableVerdicts,
        call: null,
        failureReason: "the call did not produce a validated verdict",
        citation: null,
      });
      continue;
    }

    const citations = resolveAdjudicationCitations({
      repositoryNumbers: completion.data.citedRepositoryNumbers,
      commitNumbers: completion.data.citedCommitNumbers,
      evidence: fixture.evidence,
    });

    const citedRepositories = fixture.evidence.repositories.filter((repository) =>
      citations.repositoryIds.includes(repository.githubRepositoryId),
    );

    const citation: BakeoffCitationOutcome = {
      droppedRefCount: citations.droppedRefCount,
      resolvedRepositoryCount: citations.repositoryIds.length,
      resolvedCommitCount: citations.commitIds.length,
      availableRowCount:
        fixture.evidence.repositories.length + fixture.evidence.commits.length,
      namespaceConfusionCount: readNamespaceConfusion({
        fixture,
        citedRepositoryNumbers: completion.data.citedRepositoryNumbers,
        citedCommitNumbers: completion.data.citedCommitNumbers,
      }),
      isUncitedRequiredVerdict:
        CLAIM_VERDICTS_REQUIRING_CITATION.includes(completion.data.verdict) &&
        citations.repositoryIds.length + citations.commitIds.length === 0,
      isRationaleGrounded: readRationaleGrounding({
        rationale: completion.data.rationale,
        citedRepositories,
      }),
    };

    const costUsd = (completion.usage.costNanoUsd ?? 0) / NANO_USD_PER_DOLLAR;
    totalActualCostUsd += costUsd;

    outcomes.push({
      fixtureId: fixture.id,
      expectedVerdict: fixture.expectedVerdict,
      acceptableVerdicts: fixture.acceptableVerdicts,
      failureReason: null,
      citation,
      call: {
        fixtureId: fixture.id,
        modelSlug: arm,
        servingModel: completion.servingModel,
        servingProvider: completion.servingProvider,
        attemptCount: completion.attemptCount,
        usage: completion.usage,
        verdict: completion.data.verdict,
        confidence: completion.data.confidence,
        rationale: completion.data.rationale,
        citedRepositoryNumbers: completion.data.citedRepositoryNumbers,
        citedCommitNumbers: completion.data.citedCommitNumbers,
        latencyMs: Date.now() - startedAtMs,
      },
    });

    console.log(
      `  fixture ${fixtureIndex + 1}/${fixtures.length}  ${completion.data.verdict.padEnd(22)} conf ${completion.data.confidence.toFixed(2)}  attempt ${completion.attemptCount}  $${costUsd.toFixed(4)}  ${completion.servingProvider ?? "unreported"}`,
    );

    // Per fixture rather than per arm: on a four-arm run a per-arm check is not
    // mid-run, and the overrun it exists to catch has already been paid.
    if (
      totalActualCostUsd >
      totalEstimatedCostUsd * BAKEOFF_ACTUAL_COST_ABORT_MULTIPLE
    ) {
      console.log("");
      console.log(
        `Aborting mid-run: $${totalActualCostUsd.toFixed(4)} is more than ${BAKEOFF_ACTUAL_COST_ABORT_MULTIPLE}x the $${totalEstimatedCostUsd.toFixed(4)} estimate.`,
      );
      process.exit(1);
    }
  }

  const answered = outcomes.filter((outcome) => outcome.call !== null);
  const servingProviders = [
    ...new Set(
      outcomes.flatMap((outcome) =>
        outcome.call === null ? [] : [outcome.call.servingProvider],
      ),
    ),
  ];
  // Null counts as its own distinct value: an arm where half the calls reported
  // no provider is not one we can say was homogeneous.
  const isProviderHomogeneous = servingProviders.length <= 1;

  const measuredGates = toGateOutcomes(outcomes);
  // Replaced wholesale rather than annotated, so the number is unreachable
  // without handling the status. A reader given both would read the number.
  const gates = isProviderHomogeneous
    ? measuredGates
    : (Object.fromEntries(
        BAKEOFF_REPORTED_GATES.map((gate) => [
          gate,
          {
            status: EvalMetricStatus.Degraded,
            reason: `served by ${servingProviders.length} providers`,
          },
        ]),
      ) as Record<BakeoffGate, EvalMetricOutcome>);

  const armCostUsd = answered.reduce(
    (total, outcome) =>
      total + (outcome.call?.usage.costNanoUsd ?? 0) / NANO_USD_PER_DOLLAR,
    0,
  );
  const pricedCount = answered.filter(
    (outcome) => outcome.call?.usage.costNanoUsd !== null,
  ).length;

  rollups.push({
    modelSlug: arm,
    fixtures: outcomes,
    gates,
    failedHardGates: readFailedHardGates(gates),
    confusion: computeVerdictConfusion(outcomes),
    meanConfidenceByVerdict:
      computeCalibrationMetrics(outcomes).meanConfidenceByVerdict,
    servingProviders,
    isProviderHomogeneous,
    providerStrata: toProviderStrata(outcomes),
    estimate,
    actualCostUsd: armCostUsd,
    meanCostPerFixtureUsd: pricedCount === 0 ? null : armCostUsd / pricedCount,
    promptTokenTotal: answered.reduce(
      (total, outcome) => total + (outcome.call?.usage.promptTokens ?? 0),
      0,
    ),
    completionTokenTotal: answered.reduce(
      (total, outcome) => total + (outcome.call?.usage.completionTokens ?? 0),
      0,
    ),
    cachedPromptTokenTotal: answered.reduce(
      (total, outcome) => total + (outcome.call?.usage.cachedPromptTokens ?? 0),
      0,
    ),
    answeredCount: answered.length,
    failedCount: outcomes.length - answered.length,
  });

  const rollup = rollups[rollups.length - 1];
  if (rollup === undefined) continue;

  console.log(
    `  ${rollup.answeredCount} answered, ${rollup.failedCount} failed.  actual $${armCostUsd.toFixed(4)} of $${estimate.estimatedCostUsd.toFixed(4)} estimated.`,
  );
  console.log(
    `  providers: ${rollup.providerStrata.map((stratum) => `${stratum.providerSlug ?? "unreported"} (${stratum.fixtureCount})`).join(", ") || "none"}`,
  );
  console.log(
    `  cached prompt tokens: ${rollup.cachedPromptTokenTotal.toLocaleString()} of ${rollup.promptTokenTotal.toLocaleString()}`,
  );
}

const path = await writeBakeoffRun({
  startedAt,
  arms: rollups,
  fixtureCount: fixtures.length,
  fixtureCountTarget: BAKEOFF_FIXTURE_COUNT_TARGET,
  isBelowFixtureTarget,
  constants: buildBakeoffConstantsSnapshot(),
  quantizationConstraint: OPENROUTER_PROVIDER_PREFERENCES.quantizations,
  totalEstimatedCostUsd,
  totalActualCostUsd,
  caveats: BAKEOFF_RUN_CAVEATS,
});

console.log("");
console.log("========================================");
console.log(
  `  ${rollups.length} arm(s), ${fixtures.length} fixture(s), $${totalActualCostUsd.toFixed(2)} spent`,
);
console.log("========================================");
if (isBelowFixtureTarget) {
  console.log(
    `  Provisional: ${fixtures.length} of a ${BAKEOFF_FIXTURE_COUNT_TARGET} fixture target.`,
  );
}
console.log("");
console.log(
  `  ${"check".padEnd(26)}${rollups.map((rollup) => toArmColumn(rollup.modelSlug)).join("  ")}`,
);
console.log(
  `  ${"-".repeat(26)}${rollups.map(() => "-".repeat(ARM_COLUMN_WIDTH)).join("  ")}`,
);
for (const gate of BAKEOFF_REPORTED_GATES) {
  const isHard = BAKEOFF_HARD_GATES.includes(gate);
  console.log(
    `  ${`${gate}${isHard ? " *" : ""}`.padEnd(26)}${rollups.map((rollup) => formatOutcome(rollup.gates[gate]).padStart(ARM_COLUMN_WIDTH)).join("  ")}`,
  );
}
console.log("");
console.log("  * hard gate");

for (const rollup of rollups) {
  if (rollup.failedHardGates.length > 0) {
    console.log("");
    console.log(
      `  FAILED  ${rollup.modelSlug} — ${rollup.failedHardGates.join(", ")}`,
    );
  }
  if (!rollup.isProviderHomogeneous) {
    console.log("");
    console.log(
      `  DEGRADED  ${rollup.modelSlug} — served by ${rollup.providerStrata.map((stratum) => `${stratum.providerSlug ?? "unreported"} (${stratum.fixtureCount})`).join(", ")}.`,
    );
    console.log(
      "            Its numbers describe a mixture; re-run to compare it fairly.",
    );
  }
}

for (const rollup of rollups) {
  console.log("");
  console.log(`  confusion, ${rollup.modelSlug} (rows expected, columns produced)`);
  console.log(
    `    ${"".padEnd(24)}${BAKEOFF_CONFUSION_VERDICTS.map((verdict) => verdict.slice(0, 6).padStart(8)).join("")}`,
  );
  for (const expected of BAKEOFF_CONFUSION_VERDICTS) {
    console.log(
      `    ${expected.padEnd(24)}${BAKEOFF_CONFUSION_VERDICTS.map((produced) => String(rollup.confusion[expected][produced]).padStart(8)).join("")}`,
    );
  }
  console.log(
    `    mean confidence by produced verdict: ${BAKEOFF_CONFUSION_VERDICTS.map((verdict) => `${verdict} ${formatOutcome(rollup.meanConfidenceByVerdict[verdict])}`).join("  ")}`,
  );
}

console.log("");
console.log(`Run written to ${path}`);
console.log("");

export {};
