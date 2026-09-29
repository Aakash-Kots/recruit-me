import {
  READ_REVIEW_DEPTHS,
  RECORDING_CALIBRATION_DECISION_MATCH_MS,
} from "@/lib/constants/recording-observations";
import { ObservedActivity, ReviewDepth } from "@/lib/enums/recording-observations";
import { toRate } from "@/lib/helpers/common/to-rate";
import type { RecordingCalibrationFixture } from "@/lib/schemas";
import type {
  RecordingCalibrationDecisionAgreement,
  RecordingCalibrationDecisionMatch,
  RecordingCalibrationScore,
  StoredObservationStep,
  StoredObservedDecision,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScoreRecordingCalibrationInput = {
  fixture: RecordingCalibrationFixture;
  /** Observed windows only. */
  observations: readonly StoredWindowObservation[];
};

type MatchState = {
  matches: RecordingCalibrationDecisionMatch[];
  usedKeys: ReadonlySet<string>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MINUTE_MS = 60_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Nearest first, and each observed decision matches at most one label, so two
// labels a few seconds apart can't both claim the same prompt.
/** Each labelled decision paired with the nearest unclaimed observed one within tolerance. */
function matchDecisions(
  expected: RecordingCalibrationFixture["decisions"],
  observed: readonly StoredObservedDecision[],
): RecordingCalibrationDecisionMatch[] {
  return expected.reduce<MatchState>(
    ({ matches, usedKeys }, label) => {
      const labelMs = Date.parse(label.at);
      const nearest = observed
        .filter((decision) => !usedKeys.has(decision.key))
        .map((decision) => ({
          decision,
          distanceMs: Math.abs(Date.parse(decision.askedAt) - labelMs),
        }))
        .filter(({ distanceMs }) => distanceMs <= RECORDING_CALIBRATION_DECISION_MATCH_MS)
        .toSorted((left, right) => left.distanceMs - right.distanceMs)[0]?.decision;
      return {
        matches: [
          ...matches,
          { expectedAt: label.at, expectedDepth: label.reviewDepth, observed: nearest ?? null },
        ],
        usedKeys: nearest === undefined ? usedKeys : new Set([...usedKeys, nearest.key]),
      };
    },
    { matches: [], usedKeys: new Set() },
  ).matches;
}

/** The activity with the most step time inside a span, or null when no step overlaps it. */
function findDominantActivity(
  steps: readonly StoredObservationStep[],
  startMs: number,
  endMs: number,
): ObservedActivity | null {
  const overlapByActivity = steps.reduce<ReadonlyMap<ObservedActivity, number>>(
    (totals, step) => {
      const overlapMs =
        Math.min(endMs, Date.parse(step.endedAt)) - Math.max(startMs, Date.parse(step.startedAt));
      return overlapMs <= 0
        ? totals
        : new Map([...totals, [step.activity, (totals.get(step.activity) ?? 0) + overlapMs]]);
    },
    new Map(),
  );
  return (
    [...overlapByActivity].toSorted(([, left], [, right]) => right - left)[0]?.[0] ?? null
  );
}

// Takes matches rather than a fixture so the calibration summary can pool every
// fixture's decisions instead of averaging their rates.
/** Exact and none-vs-read review-depth agreement over labelled decisions that matched one observed. */
export function scoreRecordingCalibrationDecisions(
  decisions: readonly RecordingCalibrationDecisionMatch[],
): RecordingCalibrationDecisionAgreement {
  const matched = decisions.flatMap((match) =>
    match.observed === null
      ? []
      : [{ expected: match.expectedDepth, observed: match.observed.reviewDepth }],
  );
  const stampCalls = matched.filter(
    ({ expected }) => expected === ReviewDepth.None || READ_REVIEW_DEPTHS.has(expected),
  );
  const isReadDepth = (depth: ReviewDepth | null) => depth !== null && READ_REVIEW_DEPTHS.has(depth);

  return {
    depthAgreement: toRate(
      matched.filter(({ expected, observed }) => expected === observed).length,
      matched.length,
    ),
    rubberStampAgreement: toRate(
      stampCalls.filter(({ expected, observed }) =>
        expected === ReviewDepth.None ? observed === ReviewDepth.None : isReadDepth(observed),
      ).length,
      stampCalls.length,
    ),
  };
}

// Minutes the footage never covered are left out rather than scored as misses:
// a gap is coverage's problem, not the observation prompt's.
/** How one fixture's observation compares with its hand labels. */
export function scoreRecordingCalibration({
  fixture,
  observations,
}: ScoreRecordingCalibrationInput): RecordingCalibrationScore {
  const decisions = matchDecisions(
    fixture.decisions,
    observations.flatMap((observation) => observation.decisions),
  );

  const steps = observations.flatMap((observation) => observation.steps);
  const minuteVerdicts = fixture.activities.flatMap((label) => {
    const labelStartMs = Date.parse(label.startedAt);
    const minuteCount = Math.ceil((Date.parse(label.endedAt) - labelStartMs) / MINUTE_MS);
    return Array.from({ length: Math.max(0, minuteCount) }, (_, minute) => {
      const startMs = labelStartMs + minute * MINUTE_MS;
      const dominant = findDominantActivity(steps, startMs, startMs + MINUTE_MS);
      return dominant === null ? [] : [dominant === label.activity];
    }).flat();
  });

  return {
    decisions,
    ...scoreRecordingCalibrationDecisions(decisions),
    activityAgreement: toRate(
      minuteVerdicts.filter((isMatch) => isMatch).length,
      minuteVerdicts.length,
    ),
  };
}
