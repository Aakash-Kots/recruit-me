import { RECORDING_TIMELINE_TOLERANCE_MS } from "@/lib/constants/recording-observations";
import type { RecordingTimeline } from "@/lib/schemas";
import type { StampedRecordingGap } from "@/lib/types/assessment-recordings";
import type { StoredObservationStep } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type VerifyRecordingTimelineInput = {
  timeline: RecordingTimeline;
  /** The steps the timeline call listed, merged ones widened to their run. */
  shownSteps: readonly StoredObservationStep[];
  gaps: readonly StampedRecordingGap[];
};

type RecordingTimelinePhase = RecordingTimeline["phases"][number];

type VerifyPhaseInput = {
  phase: RecordingTimelinePhase;
  number: number;
  previous: RecordingTimelinePhase | undefined;
  stepsByKey: ReadonlyMap<string, StoredObservationStep>;
  gaps: readonly StampedRecordingGap[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Every check one phase fails, worded for the retry to act on. */
function verifyPhase({
  phase,
  number,
  previous,
  stepsByKey,
  gaps,
}: VerifyPhaseInput): string[] {
  const startMs = Date.parse(phase.startedAt);
  const endMs = Date.parse(phase.endedAt);
  const unknownKeys = phase.observationKeys.filter((key) => !stepsByKey.has(key));
  const cited = phase.observationKeys.flatMap((key) => {
    const step = stepsByKey.get(key);
    return step === undefined ? [] : [step];
  });
  const citedStartMs = Math.min(...cited.map((step) => Date.parse(step.startedAt)));
  const citedEndMs = Math.max(...cited.map((step) => Date.parse(step.endedAt)));
  const isInsideGap = gaps.some(
    (gap) =>
      startMs >= Date.parse(gap.startedAt) - RECORDING_TIMELINE_TOLERANCE_MS &&
      endMs <= Date.parse(gap.endedAt) + RECORDING_TIMELINE_TOLERANCE_MS,
  );

  return [
    ...(unknownKeys.length === 0
      ? []
      : [`Phase ${number} cites ${unknownKeys.join(", ")}, which <steps> never listed.`]),
    ...(startMs >= endMs ? [`Phase ${number} does not end after it starts.`] : []),
    ...(previous !== undefined &&
    startMs < Date.parse(previous.endedAt) - RECORDING_TIMELINE_TOLERANCE_MS
      ? [`Phase ${number} starts before phase ${number - 1} ends.`]
      : []),
    ...(cited.length > 0 &&
    (citedStartMs < startMs - RECORDING_TIMELINE_TOLERANCE_MS ||
      citedEndMs > endMs + RECORDING_TIMELINE_TOLERANCE_MS)
      ? [`Phase ${number} does not cover the steps it cites, which run ${new Date(citedStartMs).toISOString()} → ${new Date(citedEndMs).toISOString()}.`]
      : []),
    ...(isInsideGap ? [`Phase ${number} sits inside a recording gap.`] : []),
  ];
}

// Bounds get a few seconds' slack: step times are whole seconds read off a clip.
/** Every way a model's timeline breaks the rules; empty when it verifies. */
export function verifyRecordingTimeline({
  timeline,
  shownSteps,
  gaps,
}: VerifyRecordingTimelineInput): string[] {
  const stepsByKey = new Map(shownSteps.map((step) => [step.key, step]));
  return timeline.phases.flatMap((phase, index) =>
    verifyPhase({
      phase,
      number: index + 1,
      previous: timeline.phases[index - 1],
      stepsByKey,
      gaps,
    }),
  );
}
