import { describe, expect, test } from "vitest";
import {
  RECORDING_OBSERVATION_MAX_SAID_ALOUD,
  RECORDING_OBSERVATION_MAX_STEPS,
  RECORDING_OBSERVATION_NOTE_CHARS,
  RECORDING_OBSERVATION_TOOL_CHARS,
} from "@/lib/constants/recording-observations";
import { RecordingObservationItem } from "@/lib/enums/capture";
import {
  ObservationVisibility,
  ObservedActivity,
  ObservedApp,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import { normalizeWindowObservation } from "@/lib/helpers/recording-observations/normalize-window-observation";
import type { RecordingObservation } from "@/lib/schemas";
import type {
  NormalizedObservationItem,
  RecordingObservationClip,
  RecordingObservationWindow,
} from "@/lib/types/recording-observations";
import { at } from "./_recording-observation-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClipInput = {
  index: number;
  start: number;
  end: number;
};

type ModelStep = RecordingObservation["steps"][number];

type StepInput = {
  clip?: number;
  start: string;
  end: string;
  description?: string;
  turnKey?: string;
};

type NormalizeInput = {
  observation?: Partial<RecordingObservation>;
  contextTurnKeys?: string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WINDOW_KEY = "W3";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A clip spanning seconds after the fixture epoch. */
function clip({ index, start, end }: ClipInput): RecordingObservationClip {
  return {
    index,
    segmentId: `seg_${index - 1}`,
    storageKey: `recordings/rec_1/seg_${index - 1}.webm`,
    mimeType: "video/webm",
    startedAt: at(start),
    endedAt: at(end),
  };
}

// Two one-minute clips with a two-second seam, so a clip's own start is what counts.
const WINDOW: RecordingObservationWindow = {
  key: WINDOW_KEY,
  ordinal: 3,
  startedAt: at(0),
  endedAt: at(122),
  clips: [
    clip({ index: 1, start: 0, end: 60 }),
    clip({ index: 2, start: 62, end: 122 }),
  ],
};

/** A model step, on clip 1 unless told otherwise. */
function step({
  clip: clipIndex = 1,
  start,
  end,
  description = "step",
  turnKey,
}: StepInput): ModelStep {
  return {
    clip: clipIndex,
    start,
    end,
    app: ObservedApp.Editor,
    activity: ObservedActivity.EditingCode,
    description,
    turnKey,
  };
}

/** Normalise an answer that is empty except for what the test sets. */
function normalize({ observation = {}, contextTurnKeys = [] }: NormalizeInput) {
  return normalizeWindowObservation({
    observation: {
      steps: [],
      unhookedAgentMoments: [],
      saidAloud: [],
      visibility: ObservationVisibility.Clear,
      ...observation,
    },
    window: WINDOW,
    contextTurnKeys,
  });
}

/** The items of one kind, in key order. */
function itemsOf(
  items: readonly NormalizedObservationItem[],
  item: RecordingObservationItem,
): NormalizedObservationItem[] {
  return items.filter(({ value }) => value.item === item);
}

/** A step item's description. */
function describeStep({ value }: NormalizedObservationItem): string {
  return value.item === RecordingObservationItem.Step ? value.description : "";
}

/** The ISO time a number of seconds after the fixture epoch. */
function iso(seconds: number): string {
  return at(seconds).toISOString();
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("normalizeWindowObservation", () => {
  test("carries the window's key, bounds, clip count and visibility", () => {
    const result = normalize({
      observation: { visibility: ObservationVisibility.PartlyUnreadable },
    });

    expect(result).toEqual({
      windowKey: WINDOW_KEY,
      rangeStart: iso(0),
      rangeEnd: iso(122),
      outcome: RecordingObservationWindowOutcome.Observed,
      visibility: ObservationVisibility.PartlyUnreadable,
      segmentCount: 2,
      items: [],
    });
  });

  test("an unreadable window keeps nothing it claimed to see", () => {
    const result = normalize({
      observation: {
        visibility: ObservationVisibility.Unreadable,
        steps: [step({ start: "00:00", end: "00:10" })],
        saidAloud: [{ clip: 1, at: "00:05", quote: "hmm" }],
      },
    });

    expect(result.outcome).toBe(RecordingObservationWindowOutcome.Unreadable);
    expect(result.visibility).toBe(ObservationVisibility.Unreadable);
    expect(result.items).toEqual([]);
  });

  describe("clip times", () => {
    test("a clip index and mm:ss offset land on the wall clock from that clip's own start", () => {
      const result = normalize({
        observation: {
          steps: [step({ clip: 2, start: "00:30", end: " 00:45 " })],
          saidAloud: [{ clip: 1, at: "00:07", quote: "ran the tests" }],
        },
      });

      expect(result.items).toMatchObject([
        { rangeStart: iso(92), rangeEnd: iso(107) },
        { rangeStart: iso(7), rangeEnd: iso(7) },
      ]);
    });

    test("an offset past the clip's end clamps to it instead of spilling into the next clip", () => {
      const result = normalize({
        observation: {
          steps: [step({ clip: 1, start: "00:50", end: "120:00" })],
          saidAloud: [{ clip: 2, at: "09:59", quote: "done" }],
        },
      });

      expect(result.items).toMatchObject([
        { rangeStart: iso(50), rangeEnd: iso(60) },
        { rangeStart: iso(122), rangeEnd: iso(122) },
      ]);
    });

    test("fractional seconds are truncated rather than dropping the item", () => {
      const result = normalize({
        observation: { steps: [step({ start: "00:10.5", end: "00:20.9" })] },
      });

      expect(result.items).toMatchObject([
        { rangeStart: iso(10), rangeEnd: iso(20) },
      ]);
    });

    test("an unknown clip index or a malformed offset drops the item", () => {
      const result = normalize({
        observation: {
          steps: [
            step({ clip: 0, start: "00:00", end: "00:05" }),
            step({ clip: 3, start: "00:00", end: "00:05" }),
            step({ start: "00:60", end: "01:05" }),
            step({ start: "0:5", end: "00:10" }),
            step({ start: "00:10", end: "1:05:00" }),
            step({ start: "abc", end: "00:10" }),
            step({ start: "0:20", end: "00:25", description: "kept" }),
          ],
          unhookedAgentMoments: [
            { clip: 4, at: "00:10", tool: "ChatGPT", description: "pasted" },
          ],
          saidAloud: [{ clip: 1, at: "ten seconds", quote: "hmm" }],
        },
      });

      expect(result.items.map(describeStep)).toEqual(["kept"]);
      expect(result.items).toMatchObject([
        { rangeStart: iso(20), rangeEnd: iso(25) },
      ]);
    });
  });

  describe("steps", () => {
    test("a step ending before it starts is dropped", () => {
      const result = normalize({
        observation: {
          steps: [
            step({ start: "00:40", end: "00:30", description: "backwards" }),
            step({ start: "00:10", end: "00:10", description: "instant" }),
          ],
        },
      });

      expect(result.items.map(describeStep)).toEqual(["instant"]);
    });

    test("steps are sorted, overlaps trimmed to the previous end, and swallowed steps dropped", () => {
      const result = normalize({
        observation: {
          steps: [
            step({ clip: 2, start: "00:00", end: "00:10", description: "later clip" }),
            step({ start: "00:20", end: "00:40", description: "overlapping" }),
            step({ start: "00:05", end: "00:25", description: "swallowed" }),
            step({ start: "00:00", end: "00:30", description: "first" }),
          ],
        },
      });

      expect(
        result.items.map((item) => ({
          description: describeStep(item),
          rangeStart: item.rangeStart,
          rangeEnd: item.rangeEnd,
        })),
      ).toEqual([
        { description: "first", rangeStart: iso(0), rangeEnd: iso(30) },
        { description: "overlapping", rangeStart: iso(30), rangeEnd: iso(40) },
        { description: "later clip", rangeStart: iso(62), rangeEnd: iso(72) },
      ]);
    });

    test(`keeps only the earliest ${RECORDING_OBSERVATION_MAX_STEPS} steps`, () => {
      const steps = Array.from(
        { length: RECORDING_OBSERVATION_MAX_STEPS + 3 },
        (_, index) => {
          const second = String(index * 2).padStart(2, "0");
          return step({
            start: `00:${second}`,
            end: `00:${second}`,
            description: `s${index}`,
          });
        },
      ).toReversed();

      const result = normalize({ observation: { steps } });

      expect(result.items).toHaveLength(RECORDING_OBSERVATION_MAX_STEPS);
      expect(describeStep(result.items[0] as NormalizedObservationItem)).toBe("s0");
      expect(describeStep(result.items.at(-1) as NormalizedObservationItem)).toBe(
        `s${RECORDING_OBSERVATION_MAX_STEPS - 1}`,
      );
    });

    test("a step keeps a turn key its context showed and drops any other", () => {
      const result = normalize({
        observation: {
          steps: [
            step({ start: "00:00", end: "00:10", turnKey: " E:turn_1 " }),
            step({ start: "00:10", end: "00:20", turnKey: "E:turn_9" }),
            step({ start: "00:20", end: "00:30" }),
          ],
        },
        contextTurnKeys: ["E:turn_1"],
      });

      expect(result.items.map(({ turnKey }) => turnKey)).toEqual([
        "E:turn_1",
        null,
        null,
      ]);
    });
  });

  describe("text", () => {
    test("free text is flattened to one line and cut to its cap with an ellipsis", () => {
      const long = "word ".repeat(100);
      const result = normalize({
        observation: {
          steps: [
            step({
              start: "00:00",
              end: "00:05",
              description: `  line one\n\n  ${long}`,
            }),
          ],
          unhookedAgentMoments: [
            {
              clip: 1,
              at: "00:10",
              tool: "t".repeat(RECORDING_OBSERVATION_TOOL_CHARS + 10),
              description: long,
            },
          ],
          saidAloud: [{ clip: 1, at: "00:11", quote: "short\tquote" }],
        },
      });
      const [kept, moment, said] = result.items;

      expect(kept?.value).toMatchObject({ item: RecordingObservationItem.Step });
      const description = describeStep(kept as NormalizedObservationItem);
      expect(description).toHaveLength(RECORDING_OBSERVATION_NOTE_CHARS);
      expect(description.startsWith("line one word word")).toBe(true);
      expect(description.endsWith("…")).toBe(true);
      expect(moment?.value).toMatchObject({
        item: RecordingObservationItem.UnhookedAgent,
        tool: `${"t".repeat(RECORDING_OBSERVATION_TOOL_CHARS - 1)}…`,
      });
      expect(said?.quote).toBe("short quote");
    });

    test("a quote exactly at its cap is kept whole", () => {
      const exact = "x".repeat(RECORDING_OBSERVATION_NOTE_CHARS);
      const result = normalize({
        observation: { saidAloud: [{ clip: 1, at: "00:01", quote: exact }] },
      });

      expect(result.items[0]?.quote).toBe(exact);
    });
  });

  describe("moments", () => {
    test(`quotes are time-ordered and capped, keeping the earliest ${RECORDING_OBSERVATION_MAX_SAID_ALOUD}`, () => {
      const result = normalize({
        observation: {
          saidAloud: [
            { clip: 2, at: "00:00", quote: "fourth" },
            { clip: 1, at: "00:30", quote: "third" },
            { clip: 1, at: "00:01", quote: "first" },
            { clip: 1, at: "00:02", quote: "second" },
          ],
        },
      });

      expect(
        result.items.map(({ quote, rangeStart }) => ({ quote, rangeStart })),
      ).toEqual([
        { quote: "first", rangeStart: iso(1) },
        { quote: "second", rangeStart: iso(2) },
        { quote: "third", rangeStart: iso(30) },
      ]);
    });
  });

  describe("keys", () => {
    test("item keys run steps, unhooked moments, then quotes under the window key", () => {
      const result = normalize({
        observation: {
          saidAloud: [{ clip: 1, at: "00:01", quote: "said" }],
          unhookedAgentMoments: [
            { clip: 1, at: "00:40", tool: "ChatGPT", description: "asked" },
          ],
          steps: [
            step({ start: "00:30", end: "00:40" }),
            step({ start: "00:00", end: "00:10" }),
          ],
        },
      });

      expect(
        result.items.map(({ itemKey, value }) => [itemKey, value.item]),
      ).toEqual([
        ["W3.1", RecordingObservationItem.Step],
        ["W3.2", RecordingObservationItem.Step],
        ["W3.3", RecordingObservationItem.UnhookedAgent],
        ["W3.4", RecordingObservationItem.SaidAloud],
      ]);
      expect(itemsOf(result.items, RecordingObservationItem.Step)).toMatchObject([
        { rangeStart: iso(0) },
        { rangeStart: iso(30) },
      ]);
    });

    test("the same answer always yields the same keys", () => {
      const observation = {
        steps: [step({ start: "00:00", end: "00:10" })],
        saidAloud: [{ clip: 2, at: "00:03", quote: "ok" }],
      };

      expect(normalize({ observation })).toEqual(normalize({ observation }));
    });
  });
});
