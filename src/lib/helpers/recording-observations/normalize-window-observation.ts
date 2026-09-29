import {
  RECORDING_OBSERVATION_MAX_NOTABLE,
  RECORDING_OBSERVATION_MAX_SAID_ALOUD,
  RECORDING_OBSERVATION_MAX_STEPS,
  RECORDING_OBSERVATION_MAX_UNHOOKED_MOMENTS,
  RECORDING_OBSERVATION_NOTE_CHARS,
  RECORDING_OBSERVATION_PROMPT_VERSION,
  RECORDING_OBSERVATION_TOOL_CHARS,
} from "@/lib/constants/recording-observations";
import {
  DecisionPointOutcome,
  DecisionPointSource,
  ObservedDecisionOutcome,
} from "@/lib/enums/recording-observations";
import type { RecordingWindowObservation } from "@/lib/schemas";
import type {
  DecisionPoint,
  RecordingObservationWindow,
  StoredObservationNote,
  StoredObservationStep,
  StoredObservedDecision,
  StoredUnhookedAgentMoment,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NormalizeWindowObservationInput = {
  observation: RecordingWindowObservation;
  window: RecordingObservationWindow;
  /** The decision points the window's context showed. */
  decisionPoints: readonly DecisionPoint[];
};

type ClipTime = {
  clip: number;
  offset: string;
};

type ModelDecision = RecordingWindowObservation["decisions"][number];

type TimedStep = Omit<StoredObservationStep, "key" | "startedAt" | "endedAt"> & {
  startMs: number;
  endMs: number;
};

type TimedNote<TItem> = {
  atMs: number;
  item: TItem;
};

type ToTimedNotesInput<TSource extends ClipTime, TItem> = {
  window: RecordingObservationWindow;
  sources: readonly TSource[];
  toItem: (source: TSource) => TItem;
  maxCount: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Fractional seconds are tolerated and truncated: the clips play at 1 fps, and
// dropping a whole step over a stray `.5` would lose more than the rounding does.
const CLIP_OFFSET_PATTERN = /^(\d{1,3}):([0-5]\d)(?:\.\d+)?$/;

const APPROVED_TELEMETRY_OUTCOMES: ReadonlySet<DecisionPointOutcome> = new Set([
  DecisionPointOutcome.Ran,
  DecisionPointOutcome.Applied,
  DecisionPointOutcome.Modified,
  DecisionPointOutcome.Failed,
]);

const REJECTED_TELEMETRY_OUTCOMES: ReadonlySet<DecisionPointOutcome> = new Set([
  DecisionPointOutcome.Rejected,
  DecisionPointOutcome.Denied,
]);

// Telemetry can't see the candidate redirect or stop the agent, so these two
// survive whatever telemetry says.
const MODEL_ONLY_OUTCOMES: ReadonlySet<ObservedDecisionOutcome> = new Set([
  ObservedDecisionOutcome.Steered,
  ObservedDecisionOutcome.Interrupted,
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Free text on one line, cut to a length with an ellipsis. */
function clipText(text: string, maxChars: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= maxChars ? flat : `${flat.slice(0, maxChars - 1)}…`;
}

// An offset past the clip's end clamps to it rather than spilling into the next
// clip, which the model never said it was looking at.
/** A `Clip n @ mm:ss` citation on the wall clock, or null for an unknown clip or a malformed offset. */
function toWallClockMs(
  window: RecordingObservationWindow,
  { clip, offset }: ClipTime,
): number | null {
  const cited = window.clips.find((candidate) => candidate.index === clip);
  const match = CLIP_OFFSET_PATTERN.exec(offset.trim());
  if (cited === undefined || match === null) return null;

  const offsetMs = (Number(match[1]) * 60 + Number(match[2])) * 1_000;
  const clipMs = cited.endedAt.getTime() - cited.startedAt.getTime();
  return cited.startedAt.getTime() + Math.min(offsetMs, clipMs);
}

// Each step starts no earlier than the one before it ended, so steps never
// double-count time; a step the trim swallows is dropped.
/** The model's steps on the wall clock, time-ordered, overlap-free and capped. */
function toTimedSteps(
  observation: RecordingWindowObservation,
  window: RecordingObservationWindow,
): TimedStep[] {
  const parsed = observation.steps.flatMap((step): TimedStep[] => {
    const startMs = toWallClockMs(window, { clip: step.clip, offset: step.start });
    const endMs = toWallClockMs(window, { clip: step.clip, offset: step.end });
    if (startMs === null || endMs === null || endMs < startMs) return [];
    return [
      {
        startMs,
        endMs,
        app: step.app,
        activity: step.activity,
        description: clipText(step.description, RECORDING_OBSERVATION_NOTE_CHARS),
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

/** How a decision ended: telemetry's answer where it has one, the model's where it can't. */
function resolveDecisionOutcome(
  point: DecisionPoint,
  modelOutcome: ObservedDecisionOutcome,
): ObservedDecisionOutcome {
  if (MODEL_ONLY_OUTCOMES.has(modelOutcome)) return modelOutcome;
  if (point.source === DecisionPointSource.PostTurnReview) return modelOutcome;
  if (APPROVED_TELEMETRY_OUTCOMES.has(point.outcome)) {
    return ObservedDecisionOutcome.Approved;
  }
  if (REJECTED_TELEMETRY_OUTCOMES.has(point.outcome)) {
    return ObservedDecisionOutcome.Rejected;
  }
  return modelOutcome;
}

/** A shown decision point with the model's answer for it, carrying its telemetry. */
function toObservedDecision(
  point: DecisionPoint,
  answer: ModelDecision | undefined,
): Omit<StoredObservedDecision, "key"> {
  const isPrompt = point.source !== DecisionPointSource.PostTurnReview;
  return {
    decisionKey: point.key,
    source: point.source,
    askedAt: point.askedAt.toISOString(),
    answeredAt: point.answeredAt?.toISOString() ?? null,
    latencyMs: point.latencyMs,
    truncated: point.truncated,
    telemetryOutcome: isPrompt ? point.outcome : null,
    toolName: isPrompt ? point.toolName : null,
    paths: isPrompt ? (point.path === null ? [] : [point.path]) : point.paths,
    reviewDepth: answer?.reviewDepth ?? null,
    outcome: resolveDecisionOutcome(
      point,
      answer?.outcome ?? ObservedDecisionOutcome.Unclear,
    ),
    onScreen:
      answer === undefined
        ? null
        : clipText(answer.onScreen, RECORDING_OBSERVATION_NOTE_CHARS),
  };
}

/** Timed items on the wall clock, time-ordered and capped; ones citing an unknown clip are dropped. */
function toTimedNotes<TSource extends ClipTime, TItem>({
  window,
  sources,
  toItem,
  maxCount,
}: ToTimedNotesInput<TSource, TItem>): TimedNote<TItem>[] {
  return sources
    .flatMap((source): TimedNote<TItem>[] => {
      const atMs = toWallClockMs(window, source);
      return atMs === null ? [] : [{ atMs, item: toItem(source) }];
    })
    .toSorted((left, right) => left.atMs - right.atMs)
    .slice(0, maxCount);
}

// Keys run steps, decisions, unhooked moments, said-aloud, then notable, each in a
// fixed order, so the same answer always yields the same `O:` keys.
/** One window's model answer as a stored observation: wall-clock times, capped text and `O:` keys. */
export function normalizeWindowObservation({
  observation,
  window,
  decisionPoints,
}: NormalizeWindowObservationInput): StoredWindowObservation {
  const shownPoints = decisionPoints
    .filter((point) => point.windowKey === window.key)
    .toSorted((left, right) => Number(left.key.slice(1)) - Number(right.key.slice(1)));
  const answers = observation.decisions.reduce<ReadonlyMap<string, ModelDecision>>(
    (byKey, decision) => {
      const key = decision.key.trim();
      return byKey.has(key) ? byKey : new Map([...byKey, [key, decision]]);
    },
    new Map(),
  );

  const steps = toTimedSteps(observation, window);
  const unhooked = toTimedNotes({
    window,
    sources: observation.unhookedAgentMoments.map((moment) => ({
      ...moment,
      offset: moment.at,
    })),
    toItem: (moment) => ({
      tool: clipText(moment.tool, RECORDING_OBSERVATION_TOOL_CHARS),
      reviewDepth: moment.reviewDepth,
      description: clipText(moment.description, RECORDING_OBSERVATION_NOTE_CHARS),
    }),
    maxCount: RECORDING_OBSERVATION_MAX_UNHOOKED_MOMENTS,
  });
  const toNotes = (
    notes: RecordingWindowObservation["saidAloud"],
    maxCount: number,
  ) =>
    toTimedNotes({
      window,
      sources: notes.map((note) => ({ ...note, offset: note.at })),
      toItem: (note) => ({
        note: clipText(note.note, RECORDING_OBSERVATION_NOTE_CHARS),
      }),
      maxCount,
    });
  const saidAloud = toNotes(observation.saidAloud, RECORDING_OBSERVATION_MAX_SAID_ALOUD);
  const notable = toNotes(observation.notable, RECORDING_OBSERVATION_MAX_NOTABLE);

  const toKey = (offset: number) => `O:${window.ordinal}.${offset + 1}`;
  const decisionsFrom = steps.length;
  const unhookedFrom = decisionsFrom + shownPoints.length;
  const saidAloudFrom = unhookedFrom + unhooked.length;
  const notableFrom = saidAloudFrom + saidAloud.length;

  return {
    windowKey: window.key,
    windowOrdinal: window.ordinal,
    startedAt: window.startedAt.toISOString(),
    endedAt: window.endedAt.toISOString(),
    promptVersion: RECORDING_OBSERVATION_PROMPT_VERSION,
    visibility: observation.visibility,
    steps: steps.map(({ startMs, endMs, ...step }, index) => ({
      key: toKey(index),
      startedAt: new Date(startMs).toISOString(),
      endedAt: new Date(endMs).toISOString(),
      ...step,
    })),
    decisions: shownPoints.map((point, index) => ({
      key: toKey(decisionsFrom + index),
      ...toObservedDecision(point, answers.get(point.key)),
    })),
    unhookedAgentMoments: unhooked.map(
      ({ atMs, item }, index): StoredUnhookedAgentMoment => ({
        key: toKey(unhookedFrom + index),
        at: new Date(atMs).toISOString(),
        ...item,
      }),
    ),
    saidAloud: saidAloud.map(
      ({ atMs, item }, index): StoredObservationNote => ({
        key: toKey(saidAloudFrom + index),
        at: new Date(atMs).toISOString(),
        ...item,
      }),
    ),
    notable: notable.map(
      ({ atMs, item }, index): StoredObservationNote => ({
        key: toKey(notableFrom + index),
        at: new Date(atMs).toISOString(),
        ...item,
      }),
    ),
  };
}
