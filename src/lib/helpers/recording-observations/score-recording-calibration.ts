import { RECORDING_CALIBRATION_MATCH_MS } from "@/lib/constants/recording-observations";
import { RecordingObservationItem } from "@/lib/enums/capture";
import {
  ObservedActivity,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import { toRate } from "@/lib/helpers/common/to-rate";
import type { RecordingCalibrationFixture } from "@/lib/schemas";
import type {
  NormalizedObservationItem,
  NormalizedWindowObservation,
  RecordingCalibrationActivityScore,
  RecordingCalibrationMomentScore,
  RecordingCalibrationScore,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScoreRecordingCalibrationInput = {
  fixture: RecordingCalibrationFixture;
  observations: readonly NormalizedWindowObservation[];
};

type ObservedStep = {
  startMs: number;
  endMs: number;
  activity: ObservedActivity;
};

type ObservedSpan = {
  startMs: number;
  endMs: number;
};

type MinuteVerdict = {
  labelled: ObservedActivity;
  observed: ObservedActivity;
};

type ScoreMomentsInput = {
  labelledAts: readonly string[];
  observed: readonly NormalizedObservationItem[];
};

type MatchState = {
  matched: number;
  usedKeys: ReadonlySet<string>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MINUTE_MS = 60_000;

const INACTIVE_ACTIVITIES: ReadonlySet<ObservedActivity> = new Set([
  ObservedActivity.Idle,
  ObservedActivity.OffTask,
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A stretch of an observed window with no step was seen and quiet, so it reads
// as idle; a minute no observed window covers has no verdict at all.
/** The activity with the most step time in a minute, idle inside a quiet watched stretch, or null when unwatched. */
function findObservedActivity(
  steps: readonly ObservedStep[],
  watched: readonly ObservedSpan[],
  startMs: number,
): ObservedActivity | null {
  const endMs = startMs + MINUTE_MS;
  const overlapByActivity = steps.reduce<ReadonlyMap<ObservedActivity, number>>(
    (totals, step) => {
      const overlapMs = Math.min(endMs, step.endMs) - Math.max(startMs, step.startMs);
      return overlapMs <= 0
        ? totals
        : new Map([...totals, [step.activity, (totals.get(step.activity) ?? 0) + overlapMs]]);
    },
    new Map(),
  );
  const dominant = [...overlapByActivity].toSorted(([, left], [, right]) => right - left)[0];
  if (dominant !== undefined) return dominant[0];

  const midpointMs = startMs + MINUTE_MS / 2;
  return watched.some((span) => span.startMs <= midpointMs && midpointMs <= span.endMs)
    ? ObservedActivity.Idle
    : null;
}

/** Per-minute agreement between the labelled activities and the observed steps. */
function scoreActivities(
  fixture: RecordingCalibrationFixture,
  observed: readonly NormalizedWindowObservation[],
): RecordingCalibrationActivityScore {
  const steps = observed.flatMap(({ items }) =>
    items.flatMap(({ rangeStart, rangeEnd, value }): ObservedStep[] =>
      value.item === RecordingObservationItem.Step
        ? [
            {
              startMs: Date.parse(rangeStart),
              endMs: Date.parse(rangeEnd),
              activity: value.activity,
            },
          ]
        : [],
    ),
  );
  const watched = observed.map(({ rangeStart, rangeEnd }) => ({
    startMs: Date.parse(rangeStart),
    endMs: Date.parse(rangeEnd),
  }));

  const verdicts = fixture.activities.flatMap((label): MinuteVerdict[] => {
    const labelStartMs = Date.parse(label.startedAt);
    const minuteCount = Math.ceil((Date.parse(label.endedAt) - labelStartMs) / MINUTE_MS);
    return Array.from({ length: Math.max(0, minuteCount) }, (_, minute) =>
      findObservedActivity(steps, watched, labelStartMs + minute * MINUTE_MS),
    ).flatMap((activity) =>
      activity === null ? [] : [{ labelled: label.activity, observed: activity }],
    );
  });

  return {
    activeAgreement: toRate(
      verdicts.filter(
        ({ labelled, observed: seen }) =>
          INACTIVE_ACTIVITIES.has(labelled) === INACTIVE_ACTIVITIES.has(seen),
      ).length,
      verdicts.length,
    ),
    activityAgreement: toRate(
      verdicts.filter(({ labelled, observed: seen }) => labelled === seen).length,
      verdicts.length,
    ),
    confusion: verdicts.reduce<RecordingCalibrationActivityScore["confusion"]>(
      (matrix, { labelled, observed: seen }) => ({
        ...matrix,
        [labelled]: { ...matrix[labelled], [seen]: (matrix[labelled]?.[seen] ?? 0) + 1 },
      }),
      {},
    ),
    scoredMinutes: verdicts.length,
  };
}

// Nearest first, and each observed moment matches at most one label, so two
// labels a few seconds apart can't both claim the same moment.
/** Recall and false positives of observed moments against labelled ones within tolerance. */
function scoreMoments({ labelledAts, observed }: ScoreMomentsInput): RecordingCalibrationMomentScore {
  const { matched } = labelledAts.reduce<MatchState>(
    (state, at) => {
      const labelMs = Date.parse(at);
      const nearest = observed
        .filter(({ itemKey }) => !state.usedKeys.has(itemKey))
        .map((item) => ({ item, distanceMs: Math.abs(Date.parse(item.rangeStart) - labelMs) }))
        .filter(({ distanceMs }) => distanceMs <= RECORDING_CALIBRATION_MATCH_MS)
        .toSorted((left, right) => left.distanceMs - right.distanceMs)[0]?.item;
      return nearest === undefined
        ? state
        : { matched: state.matched + 1, usedKeys: new Set([...state.usedKeys, nearest.itemKey]) };
    },
    { matched: 0, usedKeys: new Set() },
  );
  return {
    labelled: labelledAts.length,
    matched,
    recall: toRate(matched, labelledAts.length),
    falsePositives: observed.length - matched,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Minutes no observed window covers are left out rather than scored as misses:
// a gap, an unreadable or a failed window is coverage's problem, not the prompt's.
/** How one fixture's observations compare with its hand labels. */
export function scoreRecordingCalibration({
  fixture,
  observations,
}: ScoreRecordingCalibrationInput): RecordingCalibrationScore {
  const observed = observations.filter(
    ({ outcome }) => outcome === RecordingObservationWindowOutcome.Observed,
  );
  const items = observed.flatMap((observation) => observation.items);

  return {
    ...scoreActivities(fixture, observed),
    unhookedAgent: scoreMoments({
      labelledAts: fixture.unhookedAgentMoments.map(({ at }) => at),
      observed: items.filter(
        ({ value }) => value.item === RecordingObservationItem.UnhookedAgent,
      ),
    }),
    saidAloud: scoreMoments({
      labelledAts: fixture.saidAloud.map(({ at }) => at),
      observed: items.filter(({ value }) => value.item === RecordingObservationItem.SaidAloud),
    }),
  };
}
