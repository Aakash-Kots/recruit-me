import { describe, expect, test } from "vitest";
import {
  RECORDING_OBSERVATION_MAX_SAID_ALOUD,
  RECORDING_OBSERVATION_MAX_STEPS,
  RECORDING_OBSERVATION_NOTE_CHARS,
  RECORDING_OBSERVATION_PROMPT_VERSION,
  RECORDING_OBSERVATION_TOOL_CHARS,
} from "@/lib/constants/recording-observations";
import {
  DecisionPointOutcome,
  DecisionPointSource,
  ObservationVisibility,
  ObservedActivity,
  ObservedApp,
  ObservedDecisionOutcome,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import { normalizeWindowObservation } from "@/lib/helpers/recording-observations/normalize-window-observation";
import type { RecordingWindowObservation } from "@/lib/schemas";
import type {
  DecisionPoint,
  PostTurnReviewDecisionPoint,
  PromptDecisionPoint,
  RecordingObservationClip,
  RecordingObservationWindow,
} from "@/lib/types/recording-observations";
import { at, SESSION_ID } from "./_recording-observation-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClipInput = {
  index: number;
  start: number;
  end: number;
};

type ModelStep = RecordingWindowObservation["steps"][number];

type ModelDecision = RecordingWindowObservation["decisions"][number];

type StepInput = {
  clip?: number;
  start: string;
  end: string;
  description?: string;
};

type PromptPointInput = {
  key: string;
  outcome: DecisionPointOutcome;
  windowKey?: string;
  path?: string | null;
};

type NormalizeInput = {
  observation?: Partial<RecordingWindowObservation>;
  decisionPoints?: DecisionPoint[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WINDOW_KEY = "seg_0";

const OTHER_WINDOW_KEY = "seg_5";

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
  clips: [clip({ index: 1, start: 0, end: 60 }), clip({ index: 2, start: 62, end: 122 })],
};

/** A model step, on clip 1 unless told otherwise. */
function step({ clip = 1, start, end, description = "step" }: StepInput): ModelStep {
  return {
    clip,
    start,
    end,
    app: ObservedApp.Editor,
    activity: ObservedActivity.EditingCode,
    description,
  };
}

/** A model answer for one D key. */
function answer(
  key: string,
  outcome: ObservedDecisionOutcome = ObservedDecisionOutcome.Approved,
  reviewDepth: ReviewDepth = ReviewDepth.Read,
): ModelDecision {
  return { key, reviewDepth, onScreen: `diff for ${key}`, outcome };
}

/** A permission prompt in this window, asked at 10 s and answered at 14 s. */
function promptPoint({
  key,
  outcome,
  windowKey = WINDOW_KEY,
  path = "src/limiter.ts",
}: PromptPointInput): PromptDecisionPoint {
  return {
    key,
    windowKey,
    agentSessionId: SESSION_ID,
    askedAt: at(10),
    answeredAt: at(14),
    latencyMs: 4_000,
    visibleUntil: at(14),
    truncated: false,
    source: DecisionPointSource.Edit,
    toolName: "Edit",
    path,
    outcome,
  };
}

/** A post-turn review in this window, never answered before the window ended. */
function reviewPoint(key: string): PostTurnReviewDecisionPoint {
  return {
    key,
    windowKey: WINDOW_KEY,
    agentSessionId: SESSION_ID,
    askedAt: at(30),
    answeredAt: null,
    latencyMs: null,
    visibleUntil: at(122),
    truncated: true,
    source: DecisionPointSource.PostTurnReview,
    appliedEditCount: 2,
    paths: ["src/a.ts", "src/b.ts"],
  };
}

/** Normalise an answer that is empty except for what the test sets. */
function normalize({ observation = {}, decisionPoints = [] }: NormalizeInput) {
  return normalizeWindowObservation({
    observation: {
      steps: [],
      decisions: [],
      unhookedAgentMoments: [],
      saidAloud: [],
      notable: [],
      visibility: ObservationVisibility.Clear,
      ...observation,
    },
    window: WINDOW,
    decisionPoints,
  });
}

/** The ISO time a number of seconds after the fixture epoch. */
function iso(seconds: number): string {
  return at(seconds).toISOString();
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("normalizeWindowObservation", () => {
  test("carries the window's bounds, the prompt version and the visibility", () => {
    const result = normalize({
      observation: { visibility: ObservationVisibility.PartlyUnreadable },
    });

    expect(result).toEqual({
      windowKey: WINDOW_KEY,
      windowOrdinal: 3,
      startedAt: iso(0),
      endedAt: iso(122),
      promptVersion: RECORDING_OBSERVATION_PROMPT_VERSION,
      visibility: ObservationVisibility.PartlyUnreadable,
      steps: [],
      decisions: [],
      unhookedAgentMoments: [],
      saidAloud: [],
      notable: [],
    });
  });

  describe("clip times", () => {
    test("a clip index and mm:ss offset land on the wall clock from that clip's own start", () => {
      const result = normalize({
        observation: {
          steps: [step({ clip: 2, start: "00:30", end: " 00:45 " })],
          notable: [{ clip: 1, at: "00:07", note: "ran the tests" }],
        },
      });

      expect(result.steps).toMatchObject([{ startedAt: iso(92), endedAt: iso(107) }]);
      expect(result.notable).toMatchObject([{ at: iso(7) }]);
    });

    test("an offset past the clip's end clamps to it instead of spilling into the next clip", () => {
      const result = normalize({
        observation: {
          steps: [step({ clip: 1, start: "00:50", end: "120:00" })],
          saidAloud: [{ clip: 2, at: "09:59", note: "done" }],
        },
      });

      expect(result.steps).toMatchObject([{ startedAt: iso(50), endedAt: iso(60) }]);
      expect(result.saidAloud).toMatchObject([{ at: iso(122) }]);
    });

    test("fractional seconds are truncated rather than dropping the item", () => {
      const result = normalize({
        observation: { steps: [step({ start: "00:10.5", end: "00:20.9" })] },
      });

      expect(result.steps).toHaveLength(1);
      expect(result.steps[0]?.endedAt).toBe(
        new Date(Date.parse(result.steps[0]?.startedAt ?? "") + 10_000).toISOString(),
      );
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
            {
              clip: 4,
              at: "00:10",
              tool: "ChatGPT",
              reviewDepth: ReviewDepth.None,
              description: "pasted",
            },
          ],
          saidAloud: [{ clip: 1, at: "ten seconds", note: "hmm" }],
          notable: [{ clip: 9, at: "00:01", note: "lost" }],
        },
      });

      expect(result.steps.map((kept) => kept.description)).toEqual(["kept"]);
      expect(result.steps).toMatchObject([{ startedAt: iso(20), endedAt: iso(25) }]);
      expect(result.unhookedAgentMoments).toEqual([]);
      expect(result.saidAloud).toEqual([]);
      expect(result.notable).toEqual([]);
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

      expect(result.steps.map((kept) => kept.description)).toEqual(["instant"]);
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
        result.steps.map(({ description, startedAt, endedAt }) => ({
          description,
          startedAt,
          endedAt,
        })),
      ).toEqual([
        { description: "first", startedAt: iso(0), endedAt: iso(30) },
        { description: "overlapping", startedAt: iso(30), endedAt: iso(40) },
        { description: "later clip", startedAt: iso(62), endedAt: iso(72) },
      ]);
    });

    test(`keeps only the earliest ${RECORDING_OBSERVATION_MAX_STEPS} steps`, () => {
      const steps = Array.from({ length: RECORDING_OBSERVATION_MAX_STEPS + 3 }, (_, index) => {
        const second = String(index * 2).padStart(2, "0");
        return step({ start: `00:${second}`, end: `00:${second}`, description: `s${index}` });
      }).toReversed();

      const result = normalize({ observation: { steps } });

      expect(result.steps).toHaveLength(RECORDING_OBSERVATION_MAX_STEPS);
      expect(result.steps[0]?.description).toBe("s0");
      expect(result.steps.at(-1)?.description).toBe(`s${RECORDING_OBSERVATION_MAX_STEPS - 1}`);
    });
  });

  describe("decisions", () => {
    test("every shown point in this window appears once, in D order; unknown and repeated keys are ignored", () => {
      const result = normalize({
        observation: {
          decisions: [
            answer("D9", ObservedDecisionOutcome.Approved, ReviewDepth.Verified),
            answer(" D2 ", ObservedDecisionOutcome.Unclear, ReviewDepth.Glance),
            answer("D2", ObservedDecisionOutcome.Unclear, ReviewDepth.Verified),
            answer("D10", ObservedDecisionOutcome.Unclear, ReviewDepth.None),
          ],
        },
        decisionPoints: [
          promptPoint({ key: "D10", outcome: DecisionPointOutcome.Unresolved }),
          promptPoint({
            key: "D9",
            outcome: DecisionPointOutcome.Unresolved,
            windowKey: OTHER_WINDOW_KEY,
          }),
          promptPoint({ key: "D2", outcome: DecisionPointOutcome.Unresolved }),
        ],
      });

      expect(
        result.decisions.map(({ decisionKey, reviewDepth }) => ({ decisionKey, reviewDepth })),
      ).toEqual([
        { decisionKey: "D2", reviewDepth: ReviewDepth.Glance },
        { decisionKey: "D10", reviewDepth: ReviewDepth.None },
      ]);
    });

    test("a shown point the model skipped is unobserved, never `none`", () => {
      const result = normalize({
        decisionPoints: [
          promptPoint({ key: "D1", outcome: DecisionPointOutcome.Unresolved }),
          reviewPoint("D2"),
        ],
      });

      expect(result.decisions).toEqual([
        {
          key: "O:3.1",
          decisionKey: "D1",
          source: DecisionPointSource.Edit,
          askedAt: iso(10),
          answeredAt: iso(14),
          latencyMs: 4_000,
          truncated: false,
          telemetryOutcome: DecisionPointOutcome.Unresolved,
          toolName: "Edit",
          paths: ["src/limiter.ts"],
          reviewDepth: null,
          outcome: ObservedDecisionOutcome.Unclear,
          onScreen: null,
        },
        {
          key: "O:3.2",
          decisionKey: "D2",
          source: DecisionPointSource.PostTurnReview,
          askedAt: iso(30),
          answeredAt: null,
          latencyMs: null,
          truncated: true,
          telemetryOutcome: null,
          toolName: null,
          paths: ["src/a.ts", "src/b.ts"],
          reviewDepth: null,
          outcome: ObservedDecisionOutcome.Unclear,
          onScreen: null,
        },
      ]);
    });

    test("a skipped point still takes telemetry's outcome where it has one", () => {
      const result = normalize({
        decisionPoints: [promptPoint({ key: "D1", outcome: DecisionPointOutcome.Applied })],
      });

      expect(result.decisions).toMatchObject([
        { reviewDepth: null, onScreen: null, outcome: ObservedDecisionOutcome.Approved },
      ]);
    });

    test("a prompt with no path carries no paths", () => {
      const result = normalize({
        decisionPoints: [
          promptPoint({ key: "D1", outcome: DecisionPointOutcome.Ran, path: null }),
        ],
      });

      expect(result.decisions[0]?.paths).toEqual([]);
    });

    test("telemetry overrides approve and reject, but the model's steered and interrupted stand", () => {
      const cases = [
        {
          telemetry: DecisionPointOutcome.Applied,
          model: ObservedDecisionOutcome.Rejected,
          expected: ObservedDecisionOutcome.Approved,
        },
        {
          telemetry: DecisionPointOutcome.Ran,
          model: ObservedDecisionOutcome.Unclear,
          expected: ObservedDecisionOutcome.Approved,
        },
        {
          telemetry: DecisionPointOutcome.Modified,
          model: ObservedDecisionOutcome.Rejected,
          expected: ObservedDecisionOutcome.Approved,
        },
        {
          telemetry: DecisionPointOutcome.Failed,
          model: ObservedDecisionOutcome.Unclear,
          expected: ObservedDecisionOutcome.Approved,
        },
        {
          telemetry: DecisionPointOutcome.Denied,
          model: ObservedDecisionOutcome.Approved,
          expected: ObservedDecisionOutcome.Rejected,
        },
        {
          telemetry: DecisionPointOutcome.Rejected,
          model: ObservedDecisionOutcome.Approved,
          expected: ObservedDecisionOutcome.Rejected,
        },
        {
          telemetry: DecisionPointOutcome.Applied,
          model: ObservedDecisionOutcome.Steered,
          expected: ObservedDecisionOutcome.Steered,
        },
        {
          telemetry: DecisionPointOutcome.Denied,
          model: ObservedDecisionOutcome.Interrupted,
          expected: ObservedDecisionOutcome.Interrupted,
        },
        {
          telemetry: DecisionPointOutcome.Unresolved,
          model: ObservedDecisionOutcome.Rejected,
          expected: ObservedDecisionOutcome.Rejected,
        },
      ];

      const result = normalize({
        observation: {
          decisions: cases.map(({ model }, index) => answer(`D${index + 1}`, model)),
        },
        decisionPoints: cases.map(({ telemetry }, index) =>
          promptPoint({ key: `D${index + 1}`, outcome: telemetry }),
        ),
      });

      expect(result.decisions.map((decision) => decision.outcome)).toEqual(
        cases.map(({ expected }) => expected),
      );
      expect(result.decisions.map((decision) => decision.telemetryOutcome)).toEqual(
        cases.map(({ telemetry }) => telemetry),
      );
    });

    test("a post-turn review keeps the model's outcome", () => {
      const result = normalize({
        observation: { decisions: [answer("D1", ObservedDecisionOutcome.Rejected)] },
        decisionPoints: [reviewPoint("D1")],
      });

      expect(result.decisions).toMatchObject([
        {
          outcome: ObservedDecisionOutcome.Rejected,
          reviewDepth: ReviewDepth.Read,
          onScreen: "diff for D1",
        },
      ]);
    });
  });

  describe("text", () => {
    test("free text is flattened to one line and cut to its cap with an ellipsis", () => {
      const long = "word ".repeat(100);
      const result = normalize({
        observation: {
          steps: [step({ start: "00:00", end: "00:05", description: `  line one\n\n  ${long}` })],
          decisions: [{ ...answer("D1"), onScreen: long }],
          unhookedAgentMoments: [
            {
              clip: 1,
              at: "00:10",
              tool: "t".repeat(RECORDING_OBSERVATION_TOOL_CHARS + 10),
              reviewDepth: ReviewDepth.Glance,
              description: long,
            },
          ],
          saidAloud: [{ clip: 1, at: "00:11", note: long }],
          notable: [{ clip: 1, at: "00:12", note: "short\tnote" }],
        },
        decisionPoints: [promptPoint({ key: "D1", outcome: DecisionPointOutcome.Applied })],
      });
      const [kept] = result.steps;
      const [moment] = result.unhookedAgentMoments;

      expect(kept?.description).toHaveLength(RECORDING_OBSERVATION_NOTE_CHARS);
      expect(kept?.description.startsWith("line one word word")).toBe(true);
      expect(kept?.description.endsWith("…")).toBe(true);
      expect(result.decisions[0]?.onScreen).toHaveLength(RECORDING_OBSERVATION_NOTE_CHARS);
      expect(moment?.tool).toBe(`${"t".repeat(RECORDING_OBSERVATION_TOOL_CHARS - 1)}…`);
      expect(moment?.description).toHaveLength(RECORDING_OBSERVATION_NOTE_CHARS);
      expect(result.saidAloud[0]?.note).toHaveLength(RECORDING_OBSERVATION_NOTE_CHARS);
      expect(result.notable[0]?.note).toBe("short note");
    });

    test("text exactly at its cap is kept whole", () => {
      const exact = "x".repeat(RECORDING_OBSERVATION_NOTE_CHARS);
      const result = normalize({ observation: { notable: [{ clip: 1, at: "00:01", note: exact }] } });

      expect(result.notable[0]?.note).toBe(exact);
    });
  });

  describe("notes", () => {
    test(`timed notes are time-ordered and capped, keeping the earliest ${RECORDING_OBSERVATION_MAX_SAID_ALOUD}`, () => {
      const result = normalize({
        observation: {
          saidAloud: [
            { clip: 2, at: "00:00", note: "fourth" },
            { clip: 1, at: "00:30", note: "third" },
            { clip: 1, at: "00:01", note: "first" },
            { clip: 1, at: "00:02", note: "second" },
          ],
        },
      });

      expect(result.saidAloud.map(({ note, at: noteAt }) => ({ note, at: noteAt }))).toEqual([
        { note: "first", at: iso(1) },
        { note: "second", at: iso(2) },
        { note: "third", at: iso(30) },
      ]);
    });
  });

  describe("keys", () => {
    test("O: keys run steps, decisions, unhooked, said aloud, then notable, under the window ordinal", () => {
      const result = normalize({
        observation: {
          steps: [
            step({ start: "00:20", end: "00:30", description: "second" }),
            step({ start: "00:00", end: "00:10", description: "first" }),
          ],
          decisions: [answer("D2"), answer("D1")],
          unhookedAgentMoments: [
            {
              clip: 1,
              at: "00:15",
              tool: "Copilot Chat",
              reviewDepth: ReviewDepth.None,
              description: "accepted a suggestion",
            },
          ],
          saidAloud: [{ clip: 1, at: "00:16", note: "this looks wrong" }],
          notable: [
            { clip: 2, at: "00:05", note: "late" },
            { clip: 1, at: "00:17", note: "early" },
          ],
        },
        decisionPoints: [
          reviewPoint("D2"),
          promptPoint({ key: "D1", outcome: DecisionPointOutcome.Applied }),
        ],
      });

      expect(result.steps.map(({ key, description }) => [key, description])).toEqual([
        ["O:3.1", "first"],
        ["O:3.2", "second"],
      ]);
      expect(result.decisions.map(({ key, decisionKey }) => [key, decisionKey])).toEqual([
        ["O:3.3", "D1"],
        ["O:3.4", "D2"],
      ]);
      expect(result.unhookedAgentMoments.map(({ key }) => key)).toEqual(["O:3.5"]);
      expect(result.saidAloud.map(({ key }) => key)).toEqual(["O:3.6"]);
      expect(result.notable.map(({ key, note }) => [key, note])).toEqual([
        ["O:3.7", "early"],
        ["O:3.8", "late"],
      ]);
    });

    test("the same answer always yields the same keys", () => {
      const input: NormalizeInput = {
        observation: {
          steps: [step({ start: "00:00", end: "00:10" })],
          decisions: [answer("D1")],
          notable: [{ clip: 1, at: "00:12", note: "note" }],
        },
        decisionPoints: [promptPoint({ key: "D1", outcome: DecisionPointOutcome.Ran })],
      };

      expect(normalize(input)).toEqual(normalize(input));
    });
  });
});
