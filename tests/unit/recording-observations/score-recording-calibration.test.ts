import { describe, expect, test } from "vitest";
import { RECORDING_CALIBRATION_DECISION_MATCH_MS } from "@/lib/constants/recording-observations";
import {
  ObservedActivity,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import {
  scoreRecordingCalibration,
  scoreRecordingCalibrationDecisions,
} from "@/lib/helpers/recording-observations/score-recording-calibration";
import type { RecordingCalibrationFixture } from "@/lib/schemas";
import type {
  RecordingCalibrationDecisionMatch,
  StoredObservationStep,
  StoredObservedDecision,
} from "@/lib/types/recording-observations";
import {
  decision,
  iso,
  observation,
  step,
} from "./_stored-observation-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScoreInput = {
  labels?: RecordingCalibrationFixture["decisions"];
  activities?: RecordingCalibrationFixture["activities"];
  decisions?: StoredObservedDecision[];
  steps?: StoredObservationStep[];
};

type MatchInput = {
  expected: ReviewDepth;
  observed: ReviewDepth | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MATCH_SECONDS = RECORDING_CALIBRATION_DECISION_MATCH_MS / 1_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A fixture scored against one window over 0–600 s. */
function score({
  labels = [],
  activities = [],
  decisions = [],
  steps = [],
}: ScoreInput) {
  return scoreRecordingCalibration({
    fixture: { assessmentId: "asm_1", decisions: labels, activities },
    observations: [
      observation({ ordinal: 1, start: 0, end: 600, decisions, steps }),
    ],
  });
}

/** A labelled decision at seconds after the fixture epoch. */
function label(seconds: number, reviewDepth: ReviewDepth) {
  return { at: iso(seconds), reviewDepth };
}

/** A labelled decision already matched to an observed one of the given depth, or to none. */
function match({
  expected,
  observed,
}: MatchInput): RecordingCalibrationDecisionMatch {
  return {
    expectedAt: iso(0),
    expectedDepth: expected,
    observed: decision({ key: "O:1.1", asked: 0, reviewDepth: observed }),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("scoreRecordingCalibration", () => {
  test("each label claims the nearest observed decision no other label has claimed", () => {
    const early = decision({
      key: "O:1.1",
      asked: 100,
      reviewDepth: ReviewDepth.Read,
    });
    const late = decision({
      key: "O:1.2",
      asked: 108,
      reviewDepth: ReviewDepth.None,
    });

    const result = score({
      labels: [label(103, ReviewDepth.Read), label(105, ReviewDepth.None)],
      decisions: [late, early],
    });

    expect(result.decisions.map((each) => each.observed?.key)).toEqual([
      "O:1.1",
      "O:1.2",
    ]);
    expect(result.depthAgreement).toBe(1);
  });

  test("a label matches only within the tolerance, inclusive", () => {
    const result = score({
      labels: [
        label(100 + MATCH_SECONDS, ReviewDepth.Read),
        label(300 + MATCH_SECONDS + 1, ReviewDepth.Read),
      ],
      decisions: [
        decision({ key: "O:1.1", asked: 100, reviewDepth: ReviewDepth.Read }),
        decision({ key: "O:1.2", asked: 300, reviewDepth: ReviewDepth.Read }),
      ],
    });

    expect(result.decisions).toEqual([
      {
        expectedAt: iso(100 + MATCH_SECONDS),
        expectedDepth: ReviewDepth.Read,
        observed: expect.objectContaining({ key: "O:1.1" }),
      },
      {
        expectedAt: iso(300 + MATCH_SECONDS + 1),
        expectedDepth: ReviewDepth.Read,
        observed: null,
      },
    ]);
    expect(result.depthAgreement).toBe(1);
  });

  test("with no labels or no matches every agreement is null", () => {
    const result = score({ labels: [label(100, ReviewDepth.Read)] });

    expect(result.depthAgreement).toBeNull();
    expect(result.rubberStampAgreement).toBeNull();
    expect(result.activityAgreement).toBeNull();
  });

  test("activity agreement compares each labelled minute's dominant activity", () => {
    const result = score({
      activities: [
        {
          startedAt: iso(0),
          endedAt: iso(180),
          activity: ObservedActivity.EditingCode,
        },
      ],
      steps: [
        step({
          key: "O:1.1",
          start: 0,
          end: 50,
          activity: ObservedActivity.EditingCode,
        }),
        step({
          key: "O:1.2",
          start: 50,
          end: 60,
          activity: ObservedActivity.Idle,
        }),
        step({
          key: "O:1.3",
          start: 60,
          end: 80,
          activity: ObservedActivity.EditingCode,
        }),
        step({
          key: "O:1.4",
          start: 80,
          end: 120,
          activity: ObservedActivity.RunningTests,
        }),
      ],
    });

    // Minute 1 is editing, minute 2 mostly tests, minute 3 has no steps and is skipped.
    expect(result.activityAgreement).toBe(0.5);
  });
});

describe("scoreRecordingCalibrationDecisions", () => {
  test("depth agreement is exact over matched decisions only", () => {
    const agreement = scoreRecordingCalibrationDecisions([
      match({ expected: ReviewDepth.Read, observed: ReviewDepth.Read }),
      match({ expected: ReviewDepth.Glance, observed: ReviewDepth.None }),
      { expectedAt: iso(0), expectedDepth: ReviewDepth.None, observed: null },
    ]);

    expect(agreement.depthAgreement).toBe(0.5);
  });

  test("rubber-stamp agreement is none vs read-or-verified, glance labels left out", () => {
    const agreement = scoreRecordingCalibrationDecisions([
      match({ expected: ReviewDepth.None, observed: ReviewDepth.None }),
      match({ expected: ReviewDepth.Read, observed: ReviewDepth.Verified }),
      match({ expected: ReviewDepth.Verified, observed: ReviewDepth.Glance }),
      match({ expected: ReviewDepth.Glance, observed: ReviewDepth.Read }),
    ]);

    expect(agreement.rubberStampAgreement).toBeCloseTo(2 / 3);
  });

  test("an unobserved depth counts as disagreeing with either side of the call", () => {
    const agreement = scoreRecordingCalibrationDecisions([
      match({ expected: ReviewDepth.None, observed: null }),
      match({ expected: ReviewDepth.Read, observed: null }),
      match({ expected: ReviewDepth.Read, observed: ReviewDepth.Read }),
    ]);

    expect(agreement.rubberStampAgreement).toBeCloseTo(1 / 3);
    expect(agreement.depthAgreement).toBeCloseTo(1 / 3);
  });

  test("matches pooled from several fixtures are scored together, not averaged", () => {
    const first = score({
      labels: [label(100, ReviewDepth.None)],
      decisions: [
        decision({ key: "O:1.1", asked: 100, reviewDepth: ReviewDepth.None }),
      ],
    });
    const second = score({
      labels: [
        label(100, ReviewDepth.Read),
        label(200, ReviewDepth.Read),
        label(300, ReviewDepth.Read),
      ],
      decisions: [
        decision({ key: "O:1.1", asked: 100, reviewDepth: ReviewDepth.Read }),
        decision({ key: "O:1.2", asked: 200, reviewDepth: ReviewDepth.None }),
        decision({ key: "O:1.3", asked: 300, reviewDepth: ReviewDepth.None }),
      ],
    });

    const pooled = scoreRecordingCalibrationDecisions([
      ...first.decisions,
      ...second.decisions,
    ]);

    expect(pooled).toEqual({ depthAgreement: 0.5, rubberStampAgreement: 0.5 });
  });
});
