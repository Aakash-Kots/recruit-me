import { BAKEOFF_CONFUSION_VERDICTS } from "@/lib/constants/bakeoff";
import { ClaimVerdict } from "@/lib/enums/claims";
import { EvalMetricStatus } from "@/lib/enums/eval";
import type {
  BakeoffCalibrationMetrics,
  BakeoffFixtureOutcome,
} from "@/lib/types/bakeoff";
import type { EvalMetricOutcome } from "@/lib/types/eval";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Express a count over a sample as a measured rate, or as why there is none. */
function toRate(count: number, sampleSize: number): EvalMetricOutcome {
  if (sampleSize === 0) {
    return {
      status: EvalMetricStatus.CorpusTooSmall,
      reason: "no fixture contributed to this denominator",
    };
  }

  return {
    status: EvalMetricStatus.Measured,
    value: count / sampleSize,
    sampleSize,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Score one arm's answers against the fixtures' ground truth. Fixtures that
 * produced no answer are excluded from every denominator rather than counted.
 */
export function computeCalibrationMetrics(
  outcomes: BakeoffFixtureOutcome[],
): BakeoffCalibrationMetrics {
  const graded = outcomes.filter((outcome) => outcome.call !== null);

  if (graded.length === 0) {
    const absent: EvalMetricOutcome = {
      status: EvalMetricStatus.Degraded,
      reason: "no fixture produced an answer",
    };

    return {
      exactAccuracy: absent,
      acceptableAccuracy: absent,
      falseContradictedRate: absent,
      meanConfidenceByVerdict: Object.fromEntries(
        BAKEOFF_CONFUSION_VERDICTS.map((verdict) => [verdict, absent]),
      ) as Record<ClaimVerdict, EvalMetricOutcome>,
    };
  }

  const exactCount = graded.filter(
    (outcome) => outcome.call?.verdict === outcome.expectedVerdict,
  ).length;

  const acceptableCount = graded.filter(
    (outcome) =>
      outcome.call?.verdict === outcome.expectedVerdict ||
      (outcome.call !== null &&
        outcome.acceptableVerdicts.includes(outcome.call.verdict)),
  ).length;

  // Every fixture where a contradiction could have been the wrong answer, so a
  // set weighted toward true conflicts cannot flatter an arm.
  const contradictable = graded.filter(
    (outcome) => outcome.expectedVerdict !== ClaimVerdict.Contradicted,
  );

  // acceptableVerdicts is not honoured here, unlike accuracy: a set that widened
  // tolerance could otherwise drive the one metric with human cost to zero.
  const falseContradictedCount = contradictable.filter(
    (outcome) => outcome.call?.verdict === ClaimVerdict.Contradicted,
  ).length;

  // Grouped by the verdict the model produced, not the expected one: the rubric
  // teaches that unsupported at 0.9 is coherent, which is a claim about what the
  // model asserted rather than about whether it was right.
  const meanConfidenceByVerdict = Object.fromEntries(
    BAKEOFF_CONFUSION_VERDICTS.map((verdict) => {
      const confidences = graded.flatMap((outcome) =>
        outcome.call === null || outcome.call.verdict !== verdict
          ? []
          : // Clamped the way adjudicateClaim clamps, so an arm emitting 95 for
            // 0.95 does not drag its own mean past one.
            [Math.min(1, Math.max(0, outcome.call.confidence))],
      );

      if (confidences.length === 0) {
        return [
          verdict,
          {
            status: EvalMetricStatus.CorpusTooSmall,
            reason: "no fixture produced this verdict",
          },
        ];
      }

      return [
        verdict,
        {
          status: EvalMetricStatus.Measured,
          value:
            confidences.reduce((total, value) => total + value, 0) /
            confidences.length,
          sampleSize: confidences.length,
        },
      ];
    }),
  ) as Record<ClaimVerdict, EvalMetricOutcome>;

  return {
    exactAccuracy: toRate(exactCount, graded.length),
    acceptableAccuracy: toRate(acceptableCount, graded.length),
    falseContradictedRate: toRate(
      falseContradictedCount,
      contradictable.length,
    ),
    meanConfidenceByVerdict,
  };
}
