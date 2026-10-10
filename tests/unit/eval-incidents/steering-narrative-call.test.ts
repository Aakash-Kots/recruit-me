import { describe, expect, test } from "vitest";
import {
  STEERING_FALLBACK_NARRATIVE,
  STEERING_MAX_FINDINGS,
} from "@/lib/constants/assessment-evals";
import {
  AssessmentEvalRunStatus,
  SteeringDimension,
} from "@/lib/enums/assessment-evals";
import { EvalIncidentKind, TriState } from "@/lib/enums/eval-incidents";
import { ReviewDepth } from "@/lib/enums/recording-observations";
import {
  buildSteeringNarrativeMessages,
  toFallbackSteeringNarrative,
  verifySteeringNarrative,
} from "@/lib/helpers/eval-incidents/steering-narrative-call";
import { toEvalIncidentView } from "@/lib/helpers/eval-incidents/steering-scoring";
import type { SteeringNarrative } from "@/lib/schemas";
import type { StoredEvalDimensionRate } from "@/lib/types/assessment-evals";
import type {
  LevelledSteeringRun,
  StoredEvalIncident,
} from "@/lib/types/eval-incidents";
import { at } from "../capture-query/_capture-view-fixtures";
import {
  caughtMistakeEvidence,
  largeChangeEvidence,
  storedIncident,
} from "./_incident-fixtures";
import {
  caughtMistakeAnswers,
  observedRecording,
  TIMED_TIMING,
} from "./_steering-fixtures";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const OVERSIGHT_RATE: StoredEvalDimensionRate = {
  good: 1,
  partial: 1,
  missed: 1,
  unknown: 1,
  excluded: 0,
  weightedScore: 0.5,
  counted: 3,
};

const EMPTY_RATE: StoredEvalDimensionRate = {
  good: 0,
  partial: 0,
  missed: 0,
  unknown: 0,
  excluded: 0,
  weightedScore: null,
  counted: 0,
};

const LEVELS: LevelledSteeringRun = {
  status: AssessmentEvalRunStatus.Completed,
  level: 3,
  dimensions: [
    {
      key: SteeringDimension.Oversight,
      level: 3,
      rate: OVERSIGHT_RATE,
      incidentKeys: ["X1", "X2", "X3", "X4"],
    },
    {
      key: SteeringDimension.CatchingMistakes,
      level: null,
      rate: EMPTY_RATE,
      incidentKeys: [],
    },
    {
      key: SteeringDimension.Recovery,
      level: null,
      rate: EMPTY_RATE,
      incidentKeys: [],
    },
  ],
  isPartialEvidence: false,
};

const WATCHED: StoredEvalIncident = storedIncident({
  key: "X1",
  start: 60,
  evidence: largeChangeEvidence(),
  recording: observedRecording({
    kind: EvalIncidentKind.LargeChange,
    reviewDepth: {
      value: ReviewDepth.Read,
      moment: { key: "M:X1:01", at: at(90).toISOString() },
    },
    ranCode: { value: TriState.No, moment: null },
  }),
});

const CAUGHT: StoredEvalIncident = storedIncident({
  key: "X2",
  start: 5500,
  evidence: caughtMistakeEvidence(),
  answers: caughtMistakeAnswers(TriState.Yes, TriState.Yes),
});

const INCIDENTS = [WATCHED, CAUGHT];

const EMPTY_NARRATIVE: SteeringNarrative = {
  summary: "They checked the agent's work.",
  rationales: [],
  strengths: [],
  concerns: [],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildSteeringNarrativeMessages", () => {
  test("shows each dimension's counts and each incident's moments and outcomes, never a level", () => {
    const [, user] = buildSteeringNarrativeMessages({
      levels: LEVELS,
      incidents: INCIDENTS.map((incident) =>
        toEvalIncidentView(incident, TIMED_TIMING),
      ),
    });
    const content = user?.content ?? "";

    expect(content).toContain(
      "1 good, 1 partial and 1 missed of 3 counted incidents; 1 unknown",
    );
    expect(content).toContain('result="not enough evidence"');
    expect(content).toContain("Moment keys: M:X1:01");
    expect(content).toContain("Counted toward Oversight: good");
    expect(content).toContain("In the final stretch before the due time.");
    expect(content).not.toMatch(/level="\d"/);
  });
});

describe("verifySteeringNarrative", () => {
  test("keeps incident and moment citations and drops ones naming nothing in the run", () => {
    const verified = verifySteeringNarrative({
      narrative: {
        ...EMPTY_NARRATIVE,
        strengths: [
          { text: "Read the big change.", citations: ["M:X1:01", "X7", "X1"] },
        ],
      },
      levels: LEVELS,
      incidents: INCIDENTS,
    });

    expect(verified.strengths).toEqual([
      { text: "Read the big change.", citations: ["M:X1:01", "X1"] },
    ]);
  });

  test("drops a finding left with no citation", () => {
    const verified = verifySteeringNarrative({
      narrative: {
        ...EMPTY_NARRATIVE,
        concerns: [
          { text: "Rushed.", citations: ["X9", "M:X2:01"] },
          { text: "Skipped a test.", citations: ["X2"] },
        ],
      },
      levels: LEVELS,
      incidents: INCIDENTS,
    });

    expect(verified.concerns).toEqual([
      { text: "Skipped a test.", citations: ["X2"] },
    ]);
  });

  test("caps the findings", () => {
    const verified = verifySteeringNarrative({
      narrative: {
        ...EMPTY_NARRATIVE,
        strengths: Array.from({ length: STEERING_MAX_FINDINGS + 2 }, () => ({
          text: "Good.",
          citations: ["X1"],
        })),
      },
      levels: LEVELS,
      incidents: INCIDENTS,
    });

    expect(verified.strengths).toHaveLength(STEERING_MAX_FINDINGS);
  });

  test("an uncited rationale keeps its text, cited to its dimension's counted incidents", () => {
    const verified = verifySteeringNarrative({
      narrative: {
        ...EMPTY_NARRATIVE,
        rationales: [
          {
            dimension: SteeringDimension.Oversight,
            text: "Reviewed some changes.",
            citations: ["X9"],
          },
        ],
      },
      levels: LEVELS,
      incidents: INCIDENTS,
    });

    expect(verified.dimensions[0]).toEqual({
      key: SteeringDimension.Oversight,
      level: 3,
      rationale: "Reviewed some changes.",
      citations: ["X1", "X2", "X3"],
      rate: OVERSIGHT_RATE,
    });
  });

  test("a missing rationale reads as the dimension's counts in words", () => {
    const verified = verifySteeringNarrative({
      narrative: EMPTY_NARRATIVE,
      levels: LEVELS,
      incidents: INCIDENTS,
    });

    expect(verified.dimensions.map((dimension) => dimension.rationale)).toEqual(
      [
        "1 good, 1 partial and 1 missed of 3 counted incidents; 1 unknown.",
        "No incident counted.",
        "No incident counted.",
      ],
    );
    expect(verified.summary).toBe(EMPTY_NARRATIVE.summary);
  });
});

describe("toFallbackSteeringNarrative", () => {
  test("stores the fixed summary, the rates in words and no findings", () => {
    expect(toFallbackSteeringNarrative(LEVELS)).toEqual({
      summary: STEERING_FALLBACK_NARRATIVE,
      dimensions: [
        {
          key: SteeringDimension.Oversight,
          level: 3,
          rationale:
            "1 good, 1 partial and 1 missed of 3 counted incidents; 1 unknown.",
          citations: ["X1", "X2", "X3"],
          rate: OVERSIGHT_RATE,
        },
        {
          key: SteeringDimension.CatchingMistakes,
          level: null,
          rationale: "No incident counted.",
          citations: [],
          rate: EMPTY_RATE,
        },
        {
          key: SteeringDimension.Recovery,
          level: null,
          rationale: "No incident counted.",
          citations: [],
          rate: EMPTY_RATE,
        },
      ],
      strengths: [],
      concerns: [],
    });
  });
});
