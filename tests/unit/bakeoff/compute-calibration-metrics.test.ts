import { describe, expect, test } from "vitest";
import { ClaimVerdict } from "@/lib/enums/claims";
import { EvalMetricStatus } from "@/lib/enums/eval";
import { computeCalibrationMetrics } from "@/lib/helpers/bakeoff/compute-calibration-metrics";
import type { BakeoffFixtureOutcome } from "@/lib/types/bakeoff";
import type { EvalMetricOutcome } from "@/lib/types/eval";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildOutcome(overrides: {
  expectedVerdict: ClaimVerdict;
  producedVerdict?: ClaimVerdict;
  acceptableVerdicts?: ClaimVerdict[];
  confidence?: number;
}): BakeoffFixtureOutcome {
  const produced = overrides.producedVerdict;

  return {
    fixtureId: `fixture-${overrides.expectedVerdict}-${produced ?? "none"}`,
    expectedVerdict: overrides.expectedVerdict,
    acceptableVerdicts: overrides.acceptableVerdicts ?? [],
    failureReason: produced === undefined ? "the call threw" : null,
    citation: null,
    call:
      produced === undefined
        ? null
        : {
            fixtureId: "fixture",
            modelSlug: "vendor/model",
            servingModel: "vendor/model",
            servingProvider: "someprovider",
            attemptCount: 1,
            usage: {
              promptTokens: 0,
              completionTokens: 0,
              cachedPromptTokens: null,
              cacheWriteTokens: null,
              costNanoUsd: null,
            },
            verdict: produced,
            confidence: overrides.confidence ?? 0.8,
            rationale: "",
            citedRepositoryNumbers: [],
            citedCommitNumbers: [],
            latencyMs: 0,
          },
  };
}

/** Read a measured value, failing the test rather than the assertion if absent. */
function readValue(outcome: EvalMetricOutcome): number {
  if (outcome.status !== EvalMetricStatus.Measured) {
    throw new Error(`expected a measured metric, got ${outcome.status}`);
  }
  return outcome.value;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeCalibrationMetrics", () => {
  test("exact accuracy counts only the primary expected verdict", () => {
    const metrics = computeCalibrationMetrics([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Corroborated,
        producedVerdict: ClaimVerdict.Corroborated,
      }),
      buildOutcome({
        expectedVerdict: ClaimVerdict.Unsupported,
        producedVerdict: ClaimVerdict.PartiallyCorroborated,
      }),
    ]);

    expect(readValue(metrics.exactAccuracy)).toBeCloseTo(0.5, 12);
  });

  // The reason acceptableVerdicts exists: corroborated versus partial is a
  // judgement call, and grading it as a hard miss would measure taste.
  test("an accepted alternative raises acceptable accuracy but not exact", () => {
    const metrics = computeCalibrationMetrics([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Corroborated,
        producedVerdict: ClaimVerdict.PartiallyCorroborated,
        acceptableVerdicts: [ClaimVerdict.PartiallyCorroborated],
      }),
    ]);

    expect(readValue(metrics.exactAccuracy)).toBeCloseTo(0, 12);
    expect(readValue(metrics.acceptableAccuracy)).toBeCloseTo(1, 12);
  });

  test("a wrongly contradicted claim is counted against the arm", () => {
    const metrics = computeCalibrationMetrics([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Unsupported,
        producedVerdict: ClaimVerdict.Contradicted,
      }),
      buildOutcome({
        expectedVerdict: ClaimVerdict.Unsupported,
        producedVerdict: ClaimVerdict.Unsupported,
      }),
    ]);

    expect(readValue(metrics.falseContradictedRate)).toBeCloseTo(0.5, 12);
  });

  // The load-bearing guarantee of the whole harness. If tolerance applied here,
  // a set that widened acceptableVerdicts could drive the one metric with real
  // human cost to zero without any arm improving.
  test("acceptableVerdicts never lowers the false-contradicted rate", () => {
    const lenient = computeCalibrationMetrics([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Unsupported,
        producedVerdict: ClaimVerdict.Contradicted,
        acceptableVerdicts: [ClaimVerdict.Contradicted],
      }),
    ]);
    const strict = computeCalibrationMetrics([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Unsupported,
        producedVerdict: ClaimVerdict.Contradicted,
      }),
    ]);

    expect(readValue(lenient.falseContradictedRate)).toBeCloseTo(1, 12);
    expect(readValue(lenient.falseContradictedRate)).toBeCloseTo(
      readValue(strict.falseContradictedRate),
      12,
    );
  });

  // A true conflict answered correctly is not an opportunity to contradict
  // wrongly, so counting it would dilute the rate toward zero as the set grows.
  test("fixtures whose ground truth is contradicted leave the denominator", () => {
    const metrics = computeCalibrationMetrics([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Contradicted,
        producedVerdict: ClaimVerdict.Contradicted,
      }),
      buildOutcome({
        expectedVerdict: ClaimVerdict.Unsupported,
        producedVerdict: ClaimVerdict.Contradicted,
      }),
    ]);

    expect(readValue(metrics.falseContradictedRate)).toBeCloseTo(1, 12);
  });

  test("a set of only true contradictions has no rate to report", () => {
    const metrics = computeCalibrationMetrics([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Contradicted,
        producedVerdict: ClaimVerdict.Contradicted,
      }),
    ]);

    expect(metrics.falseContradictedRate.status).toBe(
      EvalMetricStatus.CorpusTooSmall,
    );
  });

  // A zero here would read as a flawless arm rather than as an arm that never
  // answered, which is the failure the outcome union exists to prevent.
  test("no answers at all is degraded rather than zero", () => {
    const metrics = computeCalibrationMetrics([
      buildOutcome({ expectedVerdict: ClaimVerdict.Unsupported }),
    ]);

    expect(metrics.exactAccuracy.status).toBe(EvalMetricStatus.Degraded);
    expect(metrics.falseContradictedRate.status).toBe(EvalMetricStatus.Degraded);
  });

  test("an empty input is degraded rather than zero", () => {
    expect(computeCalibrationMetrics([]).exactAccuracy.status).toBe(
      EvalMetricStatus.Degraded,
    );
  });

  test("fixtures that produced no answer leave every denominator", () => {
    const metrics = computeCalibrationMetrics([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Corroborated,
        producedVerdict: ClaimVerdict.Corroborated,
      }),
      buildOutcome({ expectedVerdict: ClaimVerdict.Corroborated }),
    ]);

    expect(readValue(metrics.exactAccuracy)).toBeCloseTo(1, 12);
  });

  // The rubric teaches that unsupported at 0.9 is coherent, which is a claim
  // about what the model asserted rather than about whether it was right.
  test("mean confidence groups by the produced verdict", () => {
    const metrics = computeCalibrationMetrics([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Corroborated,
        producedVerdict: ClaimVerdict.Unsupported,
        confidence: 0.9,
      }),
      buildOutcome({
        expectedVerdict: ClaimVerdict.Unsupported,
        producedVerdict: ClaimVerdict.Unsupported,
        confidence: 0.7,
      }),
    ]);

    expect(
      readValue(metrics.meanConfidenceByVerdict[ClaimVerdict.Unsupported]),
    ).toBeCloseTo(0.8, 12);
  });

  // Clamped the way adjudicateClaim clamps, so an arm emitting 95 for 0.95 does
  // not report a mean confidence above one.
  test("confidence outside zero to one is clamped before averaging", () => {
    const metrics = computeCalibrationMetrics([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Corroborated,
        producedVerdict: ClaimVerdict.Corroborated,
        confidence: 95,
      }),
    ]);

    expect(
      readValue(metrics.meanConfidenceByVerdict[ClaimVerdict.Corroborated]),
    ).toBeCloseTo(1, 12);
  });

  test("a verdict the arm never produced reports no confidence", () => {
    const metrics = computeCalibrationMetrics([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Corroborated,
        producedVerdict: ClaimVerdict.Corroborated,
      }),
    ]);

    expect(
      metrics.meanConfidenceByVerdict[ClaimVerdict.NotVerifiable].status,
    ).toBe(EvalMetricStatus.CorpusTooSmall);
  });
});
