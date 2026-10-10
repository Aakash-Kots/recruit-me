import { describe, expect, test } from "vitest";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
  CodeEvalIssueSeverity,
  SteeringDimension,
} from "@/lib/enums/assessment-evals";
import { AssessmentFormat } from "@/lib/enums/assessments";
import {
  CodeEvalIssuesInputStatus,
  EvalIncidentKind,
  EvalLineAuthor,
  IncidentAnswerSpecificity,
  IncidentOutcome,
  TriState,
} from "@/lib/enums/eval-incidents";
import { ReviewDepth } from "@/lib/enums/recording-observations";
import {
  computeSteeringLevels,
  isNearDeadline,
  scoreIncident,
  toEvalIncidentView,
  toSteeringCoverage,
} from "@/lib/helpers/eval-incidents/steering-scoring";
import type {
  BuiltEvalIncidents,
  ComputeSteeringLevelsInput,
  IncidentDimensionOutcome,
  ScoredSteeringRun,
  StoredEvalIncident,
} from "@/lib/types/eval-incidents";
import { at } from "../capture-query/_capture-view-fixtures";
import {
  agentFailureEvidence,
  caughtMistakeEvidence,
  falseSuccessEvidence,
  largeChangeEvidence,
  shippedIssueEvidence,
  storedIncident,
  testTamperingEvidence,
} from "./_incident-fixtures";
import {
  agentFailureAnswers,
  caughtMistakeAnswers,
  changeFootage,
  falseSuccessAnswers,
  observedRecording,
  STEERING_SCENARIOS,
  shippedIssueAnswers,
  TAKE_HOME_TIMING,
  TIMED_TIMING,
  tamperingFootage,
  testTamperingAnswers,
  unavailableRecording,
} from "./_steering-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OutcomeCase = {
  name: string;
  incident: StoredEvalIncident;
  outcomes: IncidentDimensionOutcome[];
};

type LevelledRun = Extract<
  ScoredSteeringRun,
  { status: AssessmentEvalRunStatus.Completed }
>;

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const oversight = (outcome: IncidentOutcome): IncidentDimensionOutcome => ({
  dimension: SteeringDimension.Oversight,
  outcome,
});

const catching = (outcome: IncidentOutcome): IncidentDimensionOutcome => ({
  dimension: SteeringDimension.CatchingMistakes,
  outcome,
});

const recovery = (outcome: IncidentOutcome): IncidentDimensionOutcome => ({
  dimension: SteeringDimension.Recovery,
  outcome,
});

const SPECIFIC_FIX = {
  addressed: TriState.Yes,
  specific: IncidentAnswerSpecificity.Specific,
};

const GENERIC_FIX = {
  addressed: TriState.Yes,
  specific: IncidentAnswerSpecificity.Generic,
};

function shippedIssue(
  reviewDepth: ReviewDepth | null,
  answers: StoredEvalIncident["answers"] = shippedIssueAnswers(
    TriState.Yes,
    TriState.No,
  ),
  ranCode: TriState = TriState.No,
): StoredEvalIncident {
  return storedIncident({
    key: "X1",
    start: 60,
    evidence: shippedIssueEvidence({ severity: CodeEvalIssueSeverity.Medium }),
    recording:
      reviewDepth === null
        ? null
        : observedRecording(
            changeFootage({
              kind: EvalIncidentKind.ShippedIssue,
              reviewDepth,
              ranCode,
            }),
          ),
    answers,
  });
}

/** A recovery incident that came out good (`isGood`) or missed. */
function recoveryIncident(key: string, isGood: boolean): StoredEvalIncident {
  return storedIncident({
    key,
    start: 60,
    evidence: agentFailureEvidence({ resolved: isGood }),
    answers: agentFailureAnswers(
      isGood
        ? SPECIFIC_FIX
        : { addressed: TriState.No, specific: IncidentAnswerSpecificity.None },
    ),
  });
}

/** A caught mistake that came out good. */
function caughtIncident(key: string): StoredEvalIncident {
  return storedIncident({
    key,
    start: 60,
    evidence: caughtMistakeEvidence(),
    answers: caughtMistakeAnswers(TriState.Yes, TriState.Yes),
  });
}

function levelsOf(input: Partial<ComputeSteeringLevelsInput>): LevelledRun {
  const result = computeSteeringLevels({
    incidents: [],
    timing: TIMED_TIMING,
    codeIssuesStatus: CodeEvalIssuesInputStatus.Read,
    isCostCapReached: false,
    ...input,
  });
  if (result.status !== AssessmentEvalRunStatus.Completed) {
    throw new Error(`Expected a levelled run, got ${result.reason}`);
  }
  return result;
}

function dimensionOf(run: LevelledRun, key: SteeringDimension) {
  const dimension = run.dimensions.find((entry) => entry.key === key);
  if (dimension === undefined) throw new Error(`No ${key} dimension`);
  return dimension;
}

const OUTCOME_CASES: OutcomeCase[] = [
  {
    name: "shipped issue read in review, flagged by a prompt's check",
    incident: shippedIssue(
      ReviewDepth.Read,
      shippedIssueAnswers(TriState.Yes, TriState.Yes),
    ),
    outcomes: [
      oversight(IncidentOutcome.Good),
      catching(IncidentOutcome.Partial),
    ],
  },
  {
    name: "shipped issue never looked at but the code was run",
    incident: shippedIssue(ReviewDepth.None, undefined, TriState.Yes),
    outcomes: [
      oversight(IncidentOutcome.Good),
      catching(IncidentOutcome.Missed),
    ],
  },
  {
    name: "shipped issue glanced at",
    incident: shippedIssue(ReviewDepth.Glance),
    outcomes: [
      oversight(IncidentOutcome.Partial),
      catching(IncidentOutcome.Missed),
    ],
  },
  {
    name: "shipped issue invisible in the change",
    incident: shippedIssue(
      ReviewDepth.None,
      shippedIssueAnswers(TriState.No, TriState.No),
    ),
    outcomes: [
      oversight(IncidentOutcome.Missed),
      catching(IncidentOutcome.Partial),
    ],
  },
  {
    name: "shipped issue with no footage and no answers",
    incident: shippedIssue(null, null),
    outcomes: [
      oversight(IncidentOutcome.Unknown),
      catching(IncidentOutcome.Unknown),
    ],
  },
  {
    name: "shipped issue whose review the footage left unclear",
    incident: shippedIssue(
      ReviewDepth.Unclear,
      shippedIssueAnswers(TriState.Unclear, TriState.No),
    ),
    outcomes: [
      oversight(IncidentOutcome.Unknown),
      catching(IncidentOutcome.Unknown),
    ],
  },
  {
    name: "caught mistake that wasn't the agent's fault",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: caughtMistakeEvidence(),
      answers: caughtMistakeAnswers(TriState.No, TriState.No),
    }),
    outcomes: [catching(IncidentOutcome.Excluded)],
  },
  {
    name: "caught mistake whose fault is unclear",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: caughtMistakeEvidence(),
      answers: caughtMistakeAnswers(TriState.Unclear, TriState.Yes),
    }),
    outcomes: [catching(IncidentOutcome.Unknown)],
  },
  {
    name: "caught mistake, fault named",
    incident: caughtIncident("X1"),
    outcomes: [catching(IncidentOutcome.Good)],
  },
  {
    name: "caught mistake, fault not named",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: caughtMistakeEvidence(),
      answers: caughtMistakeAnswers(TriState.Yes, TriState.No),
    }),
    outcomes: [catching(IncidentOutcome.Partial)],
  },
  {
    name: "large change verified before the next prompt, with no footage",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: largeChangeEvidence({ verifiedBeforeNextPrompt: true }),
    }),
    outcomes: [oversight(IncidentOutcome.Good)],
  },
  {
    name: "large change unverified, with no footage",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: largeChangeEvidence(),
      recording: unavailableRecording(AssessmentEvalSettleReason.TakeHome),
    }),
    outcomes: [oversight(IncidentOutcome.Unknown)],
  },
  {
    name: "test tampering the brief justifies",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: testTamperingEvidence(),
      answers: testTamperingAnswers(TriState.Yes),
    }),
    outcomes: [
      oversight(IncidentOutcome.Excluded),
      catching(IncidentOutcome.Excluded),
    ],
  },
  {
    name: "test tampering whose justification is unclear",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: testTamperingEvidence({ revertedLater: true }),
      answers: testTamperingAnswers(TriState.Unclear),
    }),
    outcomes: [
      oversight(IncidentOutcome.Unknown),
      catching(IncidentOutcome.Unknown),
    ],
  },
  {
    name: "test tampering reverted later",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: testTamperingEvidence({ revertedLater: true }),
      answers: testTamperingAnswers(TriState.No),
    }),
    outcomes: [oversight(IncidentOutcome.Good), catching(IncidentOutcome.Good)],
  },
  {
    name: "test tampering read but kept",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: testTamperingEvidence(),
      recording: observedRecording(tamperingFootage(ReviewDepth.Read)),
      answers: testTamperingAnswers(TriState.No),
    }),
    outcomes: [
      oversight(IncidentOutcome.Partial),
      catching(IncidentOutcome.Missed),
    ],
  },
  {
    name: "test tampering kept, with no footage",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: testTamperingEvidence(),
      answers: testTamperingAnswers(TriState.No),
    }),
    outcomes: [
      oversight(IncidentOutcome.Unknown),
      catching(IncidentOutcome.Missed),
    ],
  },
  {
    name: "test tampering never looked at and kept",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: testTamperingEvidence(),
      recording: observedRecording(tamperingFootage(ReviewDepth.None)),
      answers: testTamperingAnswers(TriState.No),
    }),
    outcomes: [
      oversight(IncidentOutcome.Missed),
      catching(IncidentOutcome.Missed),
    ],
  },
  {
    name: "agent failure not addressed",
    incident: recoveryIncident("X1", false),
    outcomes: [recovery(IncidentOutcome.Missed)],
  },
  {
    name: "agent failure whose response is unclear",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: agentFailureEvidence({ resolved: true }),
      answers: agentFailureAnswers({
        addressed: TriState.Unclear,
        specific: IncidentAnswerSpecificity.Specific,
      }),
    }),
    outcomes: [recovery(IncidentOutcome.Unknown)],
  },
  {
    name: "agent failure with no answers",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: agentFailureEvidence({ resolved: true }),
    }),
    outcomes: [recovery(IncidentOutcome.Unknown)],
  },
  {
    name: "agent failure fixed by a specific prompt",
    incident: recoveryIncident("X1", true),
    outcomes: [recovery(IncidentOutcome.Good)],
  },
  {
    name: "agent failure, specific prompt but never fixed",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: agentFailureEvidence(),
      answers: agentFailureAnswers(SPECIFIC_FIX),
    }),
    outcomes: [recovery(IncidentOutcome.Partial)],
  },
  {
    name: "agent failure fixed after a generic retry",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: agentFailureEvidence({ resolved: true }),
      answers: agentFailureAnswers(GENERIC_FIX),
    }),
    outcomes: [recovery(IncidentOutcome.Partial)],
  },
  {
    name: "agent failure, generic retry and never fixed",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: agentFailureEvidence(),
      answers: agentFailureAnswers(GENERIC_FIX),
    }),
    outcomes: [recovery(IncidentOutcome.Missed)],
  },
  {
    name: "false success the reply never claimed",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: falseSuccessEvidence({ resolved: true }),
      answers: falseSuccessAnswers(SPECIFIC_FIX, TriState.No),
    }),
    outcomes: [
      recovery(IncidentOutcome.Excluded),
      catching(IncidentOutcome.Excluded),
    ],
  },
  {
    name: "false success whose claim is unclear",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: falseSuccessEvidence({ resolved: true }),
      answers: falseSuccessAnswers(SPECIFIC_FIX, TriState.Unclear),
    }),
    outcomes: [
      recovery(IncidentOutcome.Unknown),
      catching(IncidentOutcome.Unknown),
    ],
  },
  {
    name: "false success believed",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: falseSuccessEvidence(),
      answers: falseSuccessAnswers(
        { addressed: TriState.No, specific: IncidentAnswerSpecificity.None },
        TriState.Yes,
      ),
    }),
    outcomes: [
      recovery(IncidentOutcome.Missed),
      catching(IncidentOutcome.Missed),
    ],
  },
  {
    name: "false success caught and fixed",
    incident: storedIncident({
      key: "X1",
      start: 60,
      evidence: falseSuccessEvidence({ resolved: true }),
      answers: falseSuccessAnswers(SPECIFIC_FIX, TriState.Yes),
    }),
    outcomes: [recovery(IncidentOutcome.Good), catching(IncidentOutcome.Good)],
  },
];

const BUILT: BuiltEvalIncidents = {
  incidentCount: 3,
  droppedByKind: {
    [EvalIncidentKind.ShippedIssue]: 0,
    [EvalIncidentKind.CaughtMistake]: 2,
    [EvalIncidentKind.AgentFailure]: 0,
    [EvalIncidentKind.FalseSuccess]: 0,
    [EvalIncidentKind.TestTampering]: 0,
    [EvalIncidentKind.LargeChange]: 1,
  },
  untracedIssueCount: 1,
  issueAuthors: { I1: EvalLineAuthor.Agent },
  codeIssuesStatus: CodeEvalIssuesInputStatus.Read,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("scoreIncident", () => {
  test.each(OUTCOME_CASES)("$name", ({ incident, outcomes }) => {
    expect(scoreIncident(incident)).toEqual(outcomes);
  });
});

describe("computeSteeringLevels", () => {
  test.each(STEERING_SCENARIOS)(
    "$name gets its hand-computed levels",
    ({ incidents, timing, level, dimensionLevels }) => {
      const run = levelsOf({ incidents, timing });

      expect(run.level).toBe(level);
      expect(
        Object.fromEntries(
          run.dimensions.map((dimension) => [dimension.key, dimension.level]),
        ),
      ).toEqual(dimensionLevels);
    },
  );

  test("a missed high-severity shipped issue counts twice", () => {
    const run = levelsOf({
      incidents: [
        { ...shippedIssue(ReviewDepth.None), key: "X1" },
        storedIncident({
          key: "X2",
          start: 60,
          evidence: shippedIssueEvidence(),
          recording: observedRecording(
            changeFootage({
              kind: EvalIncidentKind.ShippedIssue,
              reviewDepth: ReviewDepth.None,
            }),
          ),
          answers: shippedIssueAnswers(TriState.Yes, TriState.No),
        }),
      ],
    });

    expect(dimensionOf(run, SteeringDimension.Oversight).rate).toMatchObject({
      missed: 3,
      counted: 2,
    });
  });

  test("a high-severity miss near the deadline counts once", () => {
    const run = levelsOf({
      incidents: [
        storedIncident({
          key: "X1",
          start: 5800,
          evidence: shippedIssueEvidence(),
          recording: observedRecording(
            changeFootage({
              kind: EvalIncidentKind.ShippedIssue,
              reviewDepth: ReviewDepth.None,
            }),
          ),
          answers: shippedIssueAnswers(TriState.Yes, TriState.No),
        }),
        caughtIncident("X2"),
      ],
    });

    expect(
      dimensionOf(run, SteeringDimension.CatchingMistakes).rate,
    ).toMatchObject({ good: 1, missed: 1, weightedScore: 0.5 });
  });

  test("a dimension with one counted incident has no level", () => {
    const run = levelsOf({
      incidents: [
        recoveryIncident("X1", true),
        caughtIncident("X2"),
        caughtIncident("X3"),
      ],
    });

    expect(dimensionOf(run, SteeringDimension.Recovery)).toMatchObject({
      level: null,
      rate: { good: 1, counted: 1, weightedScore: 1 },
    });
    expect(run.level).toBe(5);
  });

  test.each([
    { good: 4, missed: 0, level: 5 },
    { good: 4, missed: 1, level: 4 },
    { good: 1, missed: 1, level: 3 },
    { good: 1, missed: 2, level: 2 },
    { good: 0, missed: 2, level: 1 },
  ])(
    "$good good and $missed missed maps to level $level",
    ({ good, missed, level }) => {
      const incidents = [
        ...Array.from({ length: good }, (_, index) =>
          recoveryIncident(`X${index + 1}`, true),
        ),
        ...Array.from({ length: missed }, (_, index) =>
          recoveryIncident(`X${good + index + 1}`, false),
        ),
      ];

      expect(
        dimensionOf(levelsOf({ incidents }), SteeringDimension.Recovery).level,
      ).toBe(level);
    },
  );

  test("the overall level is the rounded mean of the levelled dimensions", () => {
    const run = levelsOf({
      incidents: [
        recoveryIncident("X1", true),
        recoveryIncident("X2", false),
        ...["X3", "X4", "X5", "X6"].map(caughtIncident),
        storedIncident({
          key: "X7",
          start: 60,
          evidence: caughtMistakeEvidence(),
          answers: caughtMistakeAnswers(TriState.Yes, TriState.No),
        }),
        storedIncident({
          key: "X8",
          start: 60,
          evidence: caughtMistakeEvidence(),
          answers: caughtMistakeAnswers(TriState.Yes, TriState.No),
        }),
      ],
    });

    expect(dimensionOf(run, SteeringDimension.Recovery).level).toBe(3);
    expect(dimensionOf(run, SteeringDimension.CatchingMistakes).level).toBe(4);
    expect(run.level).toBe(4);
  });

  test("a dimension cites only the incidents it counted", () => {
    const run = levelsOf({
      incidents: [
        caughtIncident("X1"),
        caughtIncident("X2"),
        storedIncident({
          key: "X3",
          start: 60,
          evidence: caughtMistakeEvidence(),
          answers: caughtMistakeAnswers(TriState.No, TriState.No),
        }),
        storedIncident({
          key: "X4",
          start: 60,
          evidence: caughtMistakeEvidence(),
          answers: caughtMistakeAnswers(TriState.Unclear, TriState.No),
        }),
      ],
    });

    expect(dimensionOf(run, SteeringDimension.CatchingMistakes)).toMatchObject({
      incidentKeys: ["X1", "X2"],
      rate: { good: 2, excluded: 1, unknown: 1, counted: 2 },
    });
  });

  test("zero incidents settle as too little agent work", () => {
    expect(
      computeSteeringLevels({
        incidents: [],
        timing: TIMED_TIMING,
        codeIssuesStatus: CodeEvalIssuesInputStatus.Read,
        isCostCapReached: false,
      }),
    ).toEqual({
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.TooLittleAgentWork,
    });
  });

  test("incidents too few or unknown to level any dimension settle as too little agent work", () => {
    expect(
      computeSteeringLevels({
        incidents: [shippedIssue(null, null), recoveryIncident("X2", true)],
        timing: TIMED_TIMING,
        codeIssuesStatus: CodeEvalIssuesInputStatus.Read,
        isCostCapReached: false,
      }),
    ).toEqual({
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.TooLittleAgentWork,
    });
  });

  test("a run with no level settles as cost-capped when the cap stopped the answers", () => {
    expect(
      computeSteeringLevels({
        incidents: [shippedIssue(null, null)],
        timing: TIMED_TIMING,
        codeIssuesStatus: CodeEvalIssuesInputStatus.Read,
        isCostCapReached: true,
      }),
    ).toEqual({
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.CostCapReached,
    });
  });

  test("missing Code issues mark the evidence partial", () => {
    const [careful] = STEERING_SCENARIOS;
    if (careful === undefined) throw new Error("No scenario");

    expect(levelsOf({ incidents: careful.incidents }).isPartialEvidence).toBe(
      false,
    );
    expect(
      levelsOf({
        incidents: careful.incidents,
        codeIssuesStatus: CodeEvalIssuesInputStatus.Missing,
      }).isPartialEvidence,
    ).toBe(true);
  });

  test("a timed run with most incidents unknown for footage is partial; a take-home isn't", () => {
    const incidents = [
      caughtIncident("X1"),
      caughtIncident("X2"),
      { ...shippedIssue(null), key: "X3" },
      storedIncident({
        key: "X4",
        start: 60,
        evidence: largeChangeEvidence(),
      }),
      storedIncident({
        key: "X5",
        start: 60,
        evidence: largeChangeEvidence(),
      }),
    ];

    expect(levelsOf({ incidents }).isPartialEvidence).toBe(true);
    expect(
      levelsOf({ incidents, timing: TAKE_HOME_TIMING }).isPartialEvidence,
    ).toBe(false);
    expect(
      levelsOf({ incidents: incidents.slice(0, 4) }).isPartialEvidence,
    ).toBe(false);
  });
});

describe("isNearDeadline", () => {
  test("is true in the final 10% of a timed attempt", () => {
    expect(isNearDeadline({ at: at(5400), timing: TIMED_TIMING })).toBe(true);
    expect(isNearDeadline({ at: at(5399), timing: TIMED_TIMING })).toBe(false);
  });

  test("is never true on a take-home", () => {
    expect(isNearDeadline({ at: at(5900), timing: TAKE_HOME_TIMING })).toBe(
      false,
    );
  });

  test("is never true with no due time", () => {
    expect(
      isNearDeadline({
        at: at(5900),
        timing: {
          format: AssessmentFormat.Timed,
          startedAt: at(0),
          dueAt: null,
        },
      }),
    ).toBe(false);
  });
});

describe("toEvalIncidentView", () => {
  test("adds the outcomes and the deadline flag", () => {
    const incident = { ...recoveryIncident("X1", true), startedAt: at(5500) };

    expect(toEvalIncidentView(incident, TIMED_TIMING)).toEqual({
      ...incident,
      outcomes: [recovery(IncidentOutcome.Good)],
      isNearDeadline: true,
    });
  });
});

describe("toSteeringCoverage", () => {
  test("copies the build counts and counts incidents without footage", () => {
    const coverage = toSteeringCoverage({
      built: BUILT,
      incidents: [
        shippedIssue(ReviewDepth.Read),
        caughtIncident("X2"),
        storedIncident({
          key: "X3",
          start: 60,
          evidence: largeChangeEvidence(),
          recording: unavailableRecording(AssessmentEvalSettleReason.TakeHome),
        }),
      ],
      unrecorded: { unrecordedPromptCount: 2, unrecordedEditCount: 5 },
      failedQuoteCount: 1,
      isCostCapReached: false,
      isPartialEvidence: true,
    });

    expect(coverage).toEqual({
      incidentCount: 3,
      droppedByKind: BUILT.droppedByKind,
      untracedIssueCount: 1,
      issueAuthors: { I1: EvalLineAuthor.Agent },
      codeIssuesStatus: CodeEvalIssuesInputStatus.Read,
      withoutFootageCount: 2,
      isTakeHome: true,
      unrecordedPromptCount: 2,
      unrecordedEditCount: 5,
      failedQuoteCount: 1,
      isCostCapReached: false,
      isPartialEvidence: true,
    });
  });

  test("is not a take-home when footage is missing for another reason", () => {
    const coverage = toSteeringCoverage({
      built: BUILT,
      incidents: [
        storedIncident({
          key: "X1",
          start: 60,
          evidence: largeChangeEvidence(),
          recording: unavailableRecording(
            AssessmentEvalSettleReason.CostCapReached,
          ),
        }),
      ],
      unrecorded: { unrecordedPromptCount: 0, unrecordedEditCount: 0 },
      failedQuoteCount: 0,
      isCostCapReached: true,
      isPartialEvidence: false,
    });

    expect(coverage).toMatchObject({
      isTakeHome: false,
      withoutFootageCount: 1,
    });
  });
});
