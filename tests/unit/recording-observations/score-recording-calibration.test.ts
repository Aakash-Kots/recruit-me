import { describe, expect, test } from "vitest";
import { RECORDING_CALIBRATION_MATCH_MS } from "@/lib/constants/recording-observations";
import { RecordingObservationItem } from "@/lib/enums/capture";
import {
  ObservationVisibility,
  ObservedActivity,
  ObservedApp,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import { scoreRecordingCalibration } from "@/lib/helpers/recording-observations/score-recording-calibration";
import type { RecordingCalibrationFixture } from "@/lib/schemas";
import type {
  NormalizedObservationItem,
  NormalizedWindowObservation,
} from "@/lib/types/recording-observations";
import { at } from "./_recording-observation-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WindowInput = {
  start: number;
  end: number;
  items?: NormalizedObservationItem[];
  outcome?: RecordingObservationWindowOutcome;
};

type StepInput = {
  key: string;
  start: number;
  end: number;
  activity: ObservedActivity;
};

type MomentInput = {
  key: string;
  seconds: number;
};

type ActivityLabelInput = {
  start: number;
  end: number;
  activity: ObservedActivity;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MATCH_SECONDS = RECORDING_CALIBRATION_MATCH_MS / 1_000;

const EMPTY_FIXTURE: RecordingCalibrationFixture = {
  assessmentId: "asm_1",
  activities: [],
  unhookedAgentMoments: [],
  saidAloud: [],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The ISO time a number of seconds after the fixture epoch. */
function iso(seconds: number): string {
  return at(seconds).toISOString();
}

/** One normalised window spanning seconds after the fixture epoch. */
function observedWindow({
  start,
  end,
  items = [],
  outcome = RecordingObservationWindowOutcome.Observed,
}: WindowInput): NormalizedWindowObservation {
  return {
    windowKey: "W1",
    rangeStart: iso(start),
    rangeEnd: iso(end),
    outcome,
    visibility:
      outcome === RecordingObservationWindowOutcome.Failed
        ? null
        : ObservationVisibility.Clear,
    segmentCount: 1,
    items,
  };
}

/** An observed step. */
function step({ key, start, end, activity }: StepInput): NormalizedObservationItem {
  return {
    itemKey: key,
    rangeStart: iso(start),
    rangeEnd: iso(end),
    turnKey: null,
    quote: null,
    value: {
      item: RecordingObservationItem.Step,
      app: ObservedApp.Editor,
      activity,
      description: "step",
    },
  };
}

/** An observed unhooked AI moment. */
function unhooked({ key, seconds }: MomentInput): NormalizedObservationItem {
  return {
    itemKey: key,
    rangeStart: iso(seconds),
    rangeEnd: iso(seconds),
    turnKey: null,
    quote: null,
    value: {
      item: RecordingObservationItem.UnhookedAgent,
      tool: "ChatGPT",
      description: "asked",
    },
  };
}

/** An observed quote. */
function saidAloud({ key, seconds }: MomentInput): NormalizedObservationItem {
  return {
    itemKey: key,
    rangeStart: iso(seconds),
    rangeEnd: iso(seconds),
    turnKey: null,
    quote: "hmm",
    value: { item: RecordingObservationItem.SaidAloud },
  };
}

/** A labelled stretch of one activity. */
function activityLabel({ start, end, activity }: ActivityLabelInput) {
  return { startedAt: iso(start), endedAt: iso(end), activity };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("scoreRecordingCalibration", () => {
  describe("activities", () => {
    test("each labelled minute takes the step activity with the most time in it", () => {
      const result = scoreRecordingCalibration({
        fixture: {
          ...EMPTY_FIXTURE,
          activities: [
            activityLabel({ start: 0, end: 120, activity: ObservedActivity.EditingCode }),
          ],
        },
        observations: [
          observedWindow({
            start: 0,
            end: 120,
            items: [
              step({ key: "W1.1", start: 0, end: 40, activity: ObservedActivity.EditingCode }),
              step({ key: "W1.2", start: 40, end: 60, activity: ObservedActivity.Git }),
              step({ key: "W1.3", start: 60, end: 120, activity: ObservedActivity.ResearchingWeb }),
            ],
          }),
        ],
      });

      expect(result.scoredMinutes).toBe(2);
      expect(result.activityAgreement).toBe(0.5);
      expect(result.activeAgreement).toBe(1);
      expect(result.confusion).toEqual({
        [ObservedActivity.EditingCode]: {
          [ObservedActivity.EditingCode]: 1,
          [ObservedActivity.ResearchingWeb]: 1,
        },
      });
    });

    test("a watched minute with no step reads as idle", () => {
      const result = scoreRecordingCalibration({
        fixture: {
          ...EMPTY_FIXTURE,
          activities: [
            activityLabel({ start: 0, end: 60, activity: ObservedActivity.Idle }),
            activityLabel({ start: 60, end: 120, activity: ObservedActivity.ReadingDocs }),
          ],
        },
        observations: [observedWindow({ start: 0, end: 120 })],
      });

      expect(result.scoredMinutes).toBe(2);
      expect(result.activityAgreement).toBe(0.5);
      expect(result.activeAgreement).toBe(0.5);
    });

    test("off-task and idle agree on active-vs-idle without agreeing on activity", () => {
      const result = scoreRecordingCalibration({
        fixture: {
          ...EMPTY_FIXTURE,
          activities: [
            activityLabel({ start: 0, end: 60, activity: ObservedActivity.OffTask }),
          ],
        },
        observations: [observedWindow({ start: 0, end: 60 })],
      });

      expect(result.activeAgreement).toBe(1);
      expect(result.activityAgreement).toBe(0);
    });

    test("minutes no observed window covers are left out, including unreadable and failed windows", () => {
      const result = scoreRecordingCalibration({
        fixture: {
          ...EMPTY_FIXTURE,
          activities: [
            activityLabel({ start: 0, end: 180, activity: ObservedActivity.EditingCode }),
          ],
        },
        observations: [
          observedWindow({ start: 0, end: 60, outcome: RecordingObservationWindowOutcome.Unreadable }),
          observedWindow({ start: 60, end: 120, outcome: RecordingObservationWindowOutcome.Failed }),
        ],
      });

      expect(result.scoredMinutes).toBe(0);
      expect(result.activityAgreement).toBeNull();
      expect(result.activeAgreement).toBeNull();
      expect(result.confusion).toEqual({});
    });
  });

  describe("moments", () => {
    test("each label claims the nearest observed moment no other label has claimed", () => {
      const result = scoreRecordingCalibration({
        fixture: {
          ...EMPTY_FIXTURE,
          unhookedAgentMoments: [
            { at: iso(103), tool: "ChatGPT" },
            { at: iso(105), tool: "ChatGPT" },
          ],
        },
        observations: [
          observedWindow({
            start: 0,
            end: 600,
            items: [unhooked({ key: "W1.1", seconds: 100 })],
          }),
        ],
      });

      expect(result.unhookedAgent).toEqual({
        labelled: 2,
        matched: 1,
        recall: 0.5,
        falsePositives: 0,
      });
    });

    test("a label matches only within the tolerance, inclusive", () => {
      const result = scoreRecordingCalibration({
        fixture: {
          ...EMPTY_FIXTURE,
          saidAloud: [
            { at: iso(100 + MATCH_SECONDS), quote: "a" },
            { at: iso(300 + MATCH_SECONDS + 1), quote: "b" },
          ],
        },
        observations: [
          observedWindow({
            start: 0,
            end: 600,
            items: [
              saidAloud({ key: "W1.1", seconds: 100 }),
              saidAloud({ key: "W1.2", seconds: 300 }),
            ],
          }),
        ],
      });

      expect(result.saidAloud).toEqual({
        labelled: 2,
        matched: 1,
        recall: 0.5,
        falsePositives: 1,
      });
    });

    test("unhooked moments and quotes are matched only against their own kind", () => {
      const result = scoreRecordingCalibration({
        fixture: {
          ...EMPTY_FIXTURE,
          unhookedAgentMoments: [{ at: iso(50), tool: "Copilot" }],
        },
        observations: [
          observedWindow({
            start: 0,
            end: 600,
            items: [saidAloud({ key: "W1.1", seconds: 50 })],
          }),
        ],
      });

      expect(result.unhookedAgent.matched).toBe(0);
      expect(result.saidAloud).toEqual({
        labelled: 0,
        matched: 0,
        recall: null,
        falsePositives: 1,
      });
    });
  });
});
