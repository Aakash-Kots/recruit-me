import {
  OBSERVED_ACTIVITY_LABELS,
  RECORDING_TIMELINE_MAX_PHASES,
  RECORDING_TIMELINE_SUMMARY_CHARS,
} from "@/lib/constants/recording-observations";
import { RecordingTimelineSource } from "@/lib/enums/recording-observations";
import { isRecordingGapBetweenSteps } from "@/lib/helpers/recording-observations/is-recording-gap-between-steps";
import { listObservedSteps } from "@/lib/helpers/recording-observations/list-observed-steps";
import type { StampedRecordingGap } from "@/lib/types/assessment-recordings";
import type {
  StoredObservationStep,
  StoredTimeline,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildFallbackRecordingTimelineInput = {
  /** Observed windows only. */
  observations: readonly StoredWindowObservation[];
  gaps: readonly StampedRecordingGap[];
};

type DraftPhase = {
  title: string;
  startMs: number;
  endMs: number;
  steps: StoredObservationStep[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The merged phase keeps the longer side's title, so a brief detour doesn't
// rename the stretch of work it interrupted.
/** Two neighbouring draft phases as one. */
function mergePhases(earlier: DraftPhase, later: DraftPhase): DraftPhase {
  const isEarlierLonger =
    earlier.endMs - earlier.startMs >= later.endMs - later.startMs;
  return {
    title: isEarlierLonger ? earlier.title : later.title,
    startMs: earlier.startMs,
    endMs: Math.max(earlier.endMs, later.endMs),
    steps: [...earlier.steps, ...later.steps],
  };
}

/** Draft phases merged, shortest into its shorter neighbour, until they fit the cap. */
function mergeToCap(phases: readonly DraftPhase[]): DraftPhase[] {
  if (phases.length <= RECORDING_TIMELINE_MAX_PHASES) return [...phases];

  const durations = phases.map((phase) => phase.endMs - phase.startMs);
  const shortestIndex = durations.indexOf(Math.min(...durations));
  const before = phases[shortestIndex - 1];
  const after = phases[shortestIndex + 1];
  const mergesBackward =
    after === undefined ||
    (before !== undefined &&
      before.endMs - before.startMs <= after.endMs - after.startMs);
  const leftIndex = mergesBackward ? shortestIndex - 1 : shortestIndex;
  const left = phases[leftIndex];
  const right = phases[leftIndex + 1];
  if (left === undefined || right === undefined) return [...phases];

  return mergeToCap([
    ...phases.slice(0, leftIndex),
    mergePhases(left, right),
    ...phases.slice(leftIndex + 2),
  ]);
}

// A phase whose steps were all left undescribed falls back to its title, so the
// summary is never empty.
/** A phase summary from its first step descriptions, cut to fit. */
function toSummary(phase: DraftPhase): string {
  const joined = phase.steps
    .map((step) => step.description)
    .filter((description) => description.length > 0)
    .join("; ");
  if (joined.length === 0) return phase.title;
  return joined.length <= RECORDING_TIMELINE_SUMMARY_CHARS
    ? joined
    : `${joined.slice(0, RECORDING_TIMELINE_SUMMARY_CHARS - 1)}…`;
}

// Deterministic, so the eval never fails because the timeline call did; phases
// break where the activity changes or a recording gap falls.
/** A timeline built in code from the steps, for when the model's never verifies. */
export function buildFallbackRecordingTimeline({
  observations,
  gaps,
}: BuildFallbackRecordingTimelineInput): StoredTimeline {
  const steps = listObservedSteps(observations);

  const grouped = steps.reduce<DraftPhase[]>((phases, step, index) => {
    const last = phases.at(-1);
    const previous = steps[index - 1];
    const continues =
      last !== undefined &&
      previous !== undefined &&
      previous.activity === step.activity &&
      !isRecordingGapBetweenSteps(gaps, previous, step);
    return continues
      ? [
          ...phases.slice(0, -1),
          {
            ...last,
            endMs: Math.max(last.endMs, Date.parse(step.endedAt)),
            steps: [...last.steps, step],
          },
        ]
      : [
          ...phases,
          {
            title: OBSERVED_ACTIVITY_LABELS[step.activity],
            startMs: Date.parse(step.startedAt),
            endMs: Date.parse(step.endedAt),
            steps: [step],
          },
        ];
  }, []);

  return {
    source: RecordingTimelineSource.Fallback,
    phases: mergeToCap(grouped).map((phase) => ({
      title: phase.title,
      startedAt: new Date(phase.startMs).toISOString(),
      endedAt: new Date(phase.endMs).toISOString(),
      summary: toSummary(phase),
      observationKeys: phase.steps.map((step) => step.key),
    })),
  };
}
