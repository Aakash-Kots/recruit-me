import {
  RECORDING_OBSERVATION_MAX_SAID_ALOUD,
  RECORDING_OBSERVATION_MAX_STEPS,
  RECORDING_OBSERVATION_MAX_UNHOOKED_MOMENTS,
  RECORDING_OBSERVATION_NOTE_CHARS,
  RECORDING_OBSERVATION_TOOL_CHARS,
} from "@/lib/constants/recording-observations";
import { RecordingObservationItem } from "@/lib/enums/capture";
import {
  ObservationVisibility,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import { toWallClockMs } from "@/lib/helpers/recording-observations/clip-time";
import type { RecordingObservation } from "@/lib/schemas";
import type { RecordingObservationStepValue } from "@/lib/types/capture";
import type {
  ClipTime,
  NormalizedObservationItem,
  NormalizedWindowObservation,
  RecordingObservationItemValue,
  RecordingObservationWindow,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NormalizeWindowObservationInput = {
  observation: RecordingObservation;
  window: RecordingObservationWindow;
  /** The `E:` turn keys the window's context showed; a step may cite only these. */
  contextTurnKeys: readonly string[];
};

type TimedItem = Omit<NormalizedObservationItem, "itemKey" | "rangeStart" | "rangeEnd"> & {
  startMs: number;
  endMs: number;
};

type TimedStep = TimedItem & {
  value: RecordingObservationStepValue;
};

type ToTimedMomentsInput<TSource extends ClipTime> = {
  window: RecordingObservationWindow;
  sources: readonly TSource[];
  toItem: (source: TSource) => Pick<TimedItem, "quote" | "value">;
  maxCount: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Free text on one line, cut to a length with an ellipsis. */
function clipText(text: string, maxChars: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= maxChars ? flat : `${flat.slice(0, maxChars - 1)}…`;
}

// Each step starts no earlier than the one before it ended, so steps never
// double-count time; a step the trim swallows is dropped.
/** The model's steps on the wall clock, time-ordered, overlap-free and capped. */
function toTimedSteps(
  { observation, window, contextTurnKeys }: NormalizeWindowObservationInput,
): TimedStep[] {
  const knownTurnKeys = new Set(contextTurnKeys);
  const parsed = observation.steps.flatMap((step): TimedStep[] => {
    const startMs = toWallClockMs({
      clips: window.clips,
      clip: step.clip,
      offset: step.start,
    });
    const endMs = toWallClockMs({
      clips: window.clips,
      clip: step.clip,
      offset: step.end,
    });
    if (startMs === null || endMs === null || endMs < startMs) return [];
    const turnKey = step.turnKey?.trim() ?? null;
    return [
      {
        startMs,
        endMs,
        turnKey: turnKey !== null && knownTurnKeys.has(turnKey) ? turnKey : null,
        quote: null,
        value: {
          item: RecordingObservationItem.Step,
          app: step.app,
          activity: step.activity,
          description: clipText(step.description, RECORDING_OBSERVATION_NOTE_CHARS),
        },
      },
    ];
  });

  return parsed
    .toSorted((left, right) => left.startMs - right.startMs || left.endMs - right.endMs)
    .reduce<TimedStep[]>((kept, step) => {
      const previousEndMs = kept.at(-1)?.endMs ?? Number.NEGATIVE_INFINITY;
      const startMs = Math.max(step.startMs, previousEndMs);
      return step.endMs < startMs ? kept : [...kept, { ...step, startMs }];
    }, [])
    .slice(0, RECORDING_OBSERVATION_MAX_STEPS);
}

/** Point items on the wall clock, time-ordered and capped; ones citing an unknown clip are dropped. */
function toTimedMoments<TSource extends ClipTime>({
  window,
  sources,
  toItem,
  maxCount,
}: ToTimedMomentsInput<TSource>): TimedItem[] {
  return sources
    .flatMap((source): TimedItem[] => {
      const atMs = toWallClockMs({
        clips: window.clips,
        clip: source.clip,
        offset: source.offset,
      });
      return atMs === null
        ? []
        : [{ startMs: atMs, endMs: atMs, turnKey: null, ...toItem(source) }];
    })
    .toSorted((left, right) => left.startMs - right.startMs)
    .slice(0, maxCount);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Items are keyed steps first, then unhooked moments, then quotes, each in time
// order, so the same answer always yields the same `W<n>.<m>` keys.
/** One window's model answer ready to store: wall-clock ranges, capped text and item keys. */
export function normalizeWindowObservation(
  input: NormalizeWindowObservationInput,
): NormalizedWindowObservation {
  const { observation, window } = input;
  const isUnreadable = observation.visibility === ObservationVisibility.Unreadable;
  const windowRow = {
    windowKey: window.key,
    rangeStart: window.startedAt.toISOString(),
    rangeEnd: window.endedAt.toISOString(),
    visibility: observation.visibility,
    segmentCount: window.clips.length,
  };
  if (isUnreadable) {
    return { ...windowRow, outcome: RecordingObservationWindowOutcome.Unreadable, items: [] };
  }

  const items: TimedItem[] = [
    ...toTimedSteps(input),
    ...toTimedMoments({
      window,
      sources: observation.unhookedAgentMoments.map((moment) => ({
        ...moment,
        offset: moment.at,
      })),
      toItem: (moment) => ({
        quote: null,
        value: {
          item: RecordingObservationItem.UnhookedAgent,
          tool: clipText(moment.tool, RECORDING_OBSERVATION_TOOL_CHARS),
          description: clipText(moment.description, RECORDING_OBSERVATION_NOTE_CHARS),
        } satisfies RecordingObservationItemValue,
      }),
      maxCount: RECORDING_OBSERVATION_MAX_UNHOOKED_MOMENTS,
    }),
    ...toTimedMoments({
      window,
      sources: observation.saidAloud.map((said) => ({ ...said, offset: said.at })),
      toItem: (said) => ({
        quote: clipText(said.quote, RECORDING_OBSERVATION_NOTE_CHARS),
        value: { item: RecordingObservationItem.SaidAloud },
      }),
      maxCount: RECORDING_OBSERVATION_MAX_SAID_ALOUD,
    }),
  ];

  return {
    ...windowRow,
    outcome: RecordingObservationWindowOutcome.Observed,
    items: items.map(({ startMs, endMs, ...item }, index) => ({
      itemKey: `${window.key}.${index + 1}`,
      rangeStart: new Date(startMs).toISOString(),
      rangeEnd: new Date(endMs).toISOString(),
      ...item,
    })),
  };
}
