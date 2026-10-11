import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
  SteeringDimension,
} from "@/lib/enums/assessment-evals";
import {
  CodeEvalIssuesInputStatus,
  CodeIssueTraceStatus,
  EvalIncidentFilter,
  EvalIncidentKind,
  EvalLineAuthor,
  FailureResponse,
  HowNoticed,
  IncidentOutcome,
  IncidentRecordingStatus,
  TriState,
} from "@/lib/enums/eval-incidents";
import { CODE_REVIEW_OUTPUT_LIMITS } from "@/lib/constants/code-review";
import { ReviewDepth } from "@/lib/enums/recording-observations";
import {
  countIncidentsByFilter,
  describeIncidentRecording,
  describeSteeringRate,
  describeSteeringRateLine,
  filterIncidents,
  toCodeIssueTraces,
  toEvalIncidentFilter,
  toIssueConcernEvidenceId,
  toWorstIncidentOutcome,
} from "@/lib/helpers/eval-incidents/steering-report";
import type {
  StoredEvalRunCoverage,
  StoredIncidentRecording,
} from "@/lib/schemas";
import type {
  AssessmentEvalRunMeta,
  AssessmentEvalView,
  CalibratingEvalRunView,
  StoredEvalDimensionRate,
} from "@/lib/types/assessment-evals";
import type {
  EvalIncidentView,
  IncidentDimensionOutcome,
  StoredEvalIncident,
} from "@/lib/types/eval-incidents";
import { at } from "../capture-query/_capture-view-fixtures";
import {
  agentFailureEvidence,
  caughtMistakeEvidence,
  shippedIssueEvidence,
  storedIncident,
  testTamperingEvidence,
} from "./_incident-fixtures";
import {
  changeFootage,
  observedRecording,
  tamperingFootage,
  unavailableRecording,
} from "./_steering-fixtures";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const RUN_META: AssessmentEvalRunMeta = {
  runId: "run-1",
  attempt: 1,
  modelId: "model",
  providerSlug: null,
  promptVersion: 1,
  codeProfile: null,
  startedAt: null,
  completedAt: null,
  baseSha: null,
  wasTruncated: false,
  unreviewedPaths: [],
  earlierAttempts: [],
  isUpstreamChanged: false,
  narrativePromptVersion: 1,
  recordingPromptVersion: 1,
  sessionRecordId: "record-1",
  upstreamAttempts: { [AssessmentEval.Code]: 1 },
};

const COVERAGE: StoredEvalRunCoverage = {
  incidentCount: 1,
  droppedByKind: {
    [EvalIncidentKind.ShippedIssue]: 0,
    [EvalIncidentKind.CaughtMistake]: 0,
    [EvalIncidentKind.AgentFailure]: 0,
    [EvalIncidentKind.FalseSuccess]: 0,
    [EvalIncidentKind.TestTampering]: 0,
    [EvalIncidentKind.LargeChange]: 0,
  },
  untracedIssueCount: 0,
  issueAuthors: {
    I1: EvalLineAuthor.Agent,
    I2: EvalLineAuthor.Candidate,
    I3: EvalLineAuthor.Mixed,
  },
  codeIssuesStatus: CodeEvalIssuesInputStatus.Read,
  withoutFootageCount: 0,
  isTakeHome: false,
  unrecordedPromptCount: 0,
  unrecordedEditCount: 0,
  failedQuoteCount: 0,
  isCostCapReached: false,
  isPartialEvidence: false,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function rate(
  overrides: Partial<StoredEvalDimensionRate>,
): StoredEvalDimensionRate {
  return {
    good: 0,
    partial: 0,
    missed: 0,
    unknown: 0,
    excluded: 0,
    weightedScore: null,
    counted: 0,
    ...overrides,
  };
}

function withRecording(
  incident: StoredEvalIncident,
  recording: StoredIncidentRecording,
): StoredEvalIncident {
  return { ...incident, recording };
}

function unwatchedRecording(
  status:
    | IncidentRecordingStatus.Unrecorded
    | IncidentRecordingStatus.Failed
    | IncidentRecordingStatus.SkippedCostCap,
): StoredIncidentRecording {
  return {
    windowStart: at(30).toISOString(),
    windowEnd: at(90).toISOString(),
    windowCapped: false,
    inUnrecordedStretch: false,
    status,
  };
}

function incidentView(
  key: string,
  outcomes: IncidentDimensionOutcome[],
): EvalIncidentView {
  return {
    ...storedIncident({ key, start: 0, evidence: shippedIssueEvidence() }),
    outcomes,
    isNearDeadline: false,
  };
}

function steeringView(run: AssessmentEvalView["run"]): AssessmentEvalView {
  return {
    eval: AssessmentEval.Steering,
    label: "Steering",
    run,
    calibrationLevels: null,
    awaitingUpstream: null,
  };
}

function completedSteeringRun(
  overrides: Partial<CalibratingEvalRunView> = {},
): CalibratingEvalRunView {
  return {
    ...RUN_META,
    status: AssessmentEvalRunStatus.Completed,
    isInCalibration: true,
    level: null,
    levelLabel: null,
    summary: "Watched the agent closely.",
    dimensions: [],
    strengths: [],
    concerns: [],
    criteria: null,
    isPromptStale: false,
    coverage: COVERAGE,
    incidents: [],
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeSteeringRate", () => {
  test("words each dimension's rate", () => {
    expect(
      describeSteeringRate({
        key: SteeringDimension.Oversight,
        rate: rate({ good: 4, missed: 3, counted: 7 }),
      })?.headline,
    ).toBe("Reviewed 4 of 7 agent changes");
    expect(
      describeSteeringRate({
        key: SteeringDimension.CatchingMistakes,
        rate: rate({ good: 3, missed: 1, counted: 4 }),
      })?.headline,
    ).toBe("Caught 3 of 4 mistakes");
    expect(
      describeSteeringRate({
        key: SteeringDimension.Recovery,
        rate: rate({ good: 2, missed: 1, counted: 3 }),
      })?.headline,
    ).toBe("Recovered from 2 of 3 failures");
  });

  test("notes partials and unjudged incidents apart from the headline", () => {
    expect(
      describeSteeringRate({
        key: SteeringDimension.Oversight,
        rate: rate({ good: 2, partial: 1, missed: 1, unknown: 2, counted: 4 }),
      }),
    ).toEqual({
      headline: "Reviewed 2 of 4 agent changes",
      partialNote: "1 partly",
      unknownNote: "2 couldn't be judged",
    });
  });

  test("says there was nothing to rate when nothing counted", () => {
    expect(
      describeSteeringRate({
        key: SteeringDimension.Recovery,
        rate: rate({ unknown: 1 }),
      })?.headline,
    ).toBe("No failures to rate");
  });

  test("is null for another eval's dimension or a missing rate", () => {
    expect(
      describeSteeringRate({ key: "correctness", rate: rate({ counted: 2 }) }),
    ).toBeNull();
    expect(
      describeSteeringRate({ key: SteeringDimension.Oversight, rate: null }),
    ).toBeNull();
  });
});

describe("describeSteeringRateLine", () => {
  test("joins every counted dimension and leaves out the rest", () => {
    expect(
      describeSteeringRateLine([
        {
          key: SteeringDimension.Oversight,
          rate: rate({ good: 4, missed: 3, counted: 7 }),
        },
        { key: SteeringDimension.CatchingMistakes, rate: rate({}) },
        {
          key: SteeringDimension.Recovery,
          rate: rate({ good: 2, missed: 1, counted: 3 }),
        },
      ]),
    ).toBe("Reviewed 4 of 7 · Recovered 2 of 3");
  });

  test("says so when no dimension counted anything", () => {
    expect(
      describeSteeringRateLine([
        { key: SteeringDimension.Oversight, rate: rate({ unknown: 2 }) },
        { key: SteeringDimension.Recovery, rate: null },
      ]),
    ).toBe("Not enough incidents to rate");
  });
});

describe("describeIncidentRecording", () => {
  const shipped = storedIncident({
    key: "X1",
    start: 0,
    evidence: shippedIssueEvidence(),
  });

  test("words a change the candidate read and ran", () => {
    const reading = describeIncidentRecording(
      withRecording(
        shipped,
        observedRecording(
          changeFootage({
            kind: EvalIncidentKind.ShippedIssue,
            reviewDepth: ReviewDepth.Read,
            ranCode: TriState.Yes,
          }),
        ),
      ),
    );
    expect(reading.summary).toBe("Read the change and ran the code");
    expect(reading.watchTimes).toEqual([at(0)]);
  });

  test("leaves out an unclear answer, and says so when every answer is unclear", () => {
    expect(
      describeIncidentRecording(
        withRecording(
          shipped,
          observedRecording(
            changeFootage({
              kind: EvalIncidentKind.ShippedIssue,
              reviewDepth: ReviewDepth.Unclear,
              ranCode: TriState.No,
            }),
          ),
        ),
      ).summary,
    ).toBe("Didn't run the code");
    expect(
      describeIncidentRecording(
        withRecording(
          storedIncident({
            key: "X2",
            start: 0,
            evidence: testTamperingEvidence(),
          }),
          observedRecording(tamperingFootage(ReviewDepth.Unclear)),
        ),
      ).summary,
    ).toBe("The footage didn't settle what they did");
  });

  test("words how a caught mistake was noticed", () => {
    expect(
      describeIncidentRecording(
        withRecording(
          storedIncident({
            key: "X3",
            start: 0,
            evidence: caughtMistakeEvidence(),
          }),
          observedRecording({
            kind: EvalIncidentKind.CaughtMistake,
            howNoticed: { value: HowNoticed.SawError, moment: null },
          }),
        ),
      ).summary,
    ).toBe("Noticed it from an error");
  });

  test("words what the candidate did after a failure, with its moments as Watch times", () => {
    const reading = describeIncidentRecording(
      withRecording(
        storedIncident({
          key: "X4",
          start: 0,
          evidence: agentFailureEvidence(),
        }),
        observedRecording({
          kind: EvalIncidentKind.AgentFailure,
          sawFailure: {
            value: TriState.Yes,
            moment: { key: "M:X4:01", at: at(45).toISOString() },
          },
          response: FailureResponse.Reprompted,
        }),
      ),
    );
    expect(reading.summary).toBe("Saw the failure and re-prompted");
    expect(reading.watchTimes).toEqual([at(45)]);
  });

  test("keeps at most two spoken quotes", () => {
    const recording = observedRecording(tamperingFootage(ReviewDepth.Read));
    if (recording.status !== IncidentRecordingStatus.Observed) {
      throw new Error("expected an observed recording");
    }
    const reading = describeIncidentRecording(
      withRecording(shipped, {
        ...recording,
        spokenAloud: ["one", "two", "three"].map((quote) => ({
          quote,
          at: at(10).toISOString(),
        })),
      }),
    );
    expect(reading.quotes).toEqual(["one", "two"]);
  });

  test("says why there's no footage, with a Watch only where footage exists", () => {
    expect(
      describeIncidentRecording(
        withRecording(
          shipped,
          unavailableRecording(AssessmentEvalSettleReason.TakeHome),
        ),
      ),
    ).toEqual({
      summary: "Take-home: not recorded",
      unrecordedNote: null,
      quotes: [],
      watchTimes: [],
    });
    expect(
      describeIncidentRecording(
        withRecording(
          shipped,
          unavailableRecording(AssessmentEvalSettleReason.NoRecording),
        ),
      ).summary,
    ).toBe("Recording unavailable");

    const unrecorded = describeIncidentRecording(
      withRecording(
        shipped,
        unwatchedRecording(IncidentRecordingStatus.Unrecorded),
      ),
    );
    expect(unrecorded.summary).toBe("Not recorded");
    expect(unrecorded.watchTimes).toEqual([]);

    const failed = describeIncidentRecording(
      withRecording(
        shipped,
        unwatchedRecording(IncidentRecordingStatus.Failed),
      ),
    );
    expect(failed.summary).toBe("Recording check failed");
    expect(failed.watchTimes).toEqual([at(30)]);

    expect(
      describeIncidentRecording(
        withRecording(
          shipped,
          unwatchedRecording(IncidentRecordingStatus.SkippedCostCap),
        ),
      ).summary,
    ).toBe("Skipped: cost cap");
    expect(describeIncidentRecording(shipped).summary).toBe(
      "Recording not checked",
    );
  });

  test("notes agent activity in an unrecorded stretch", () => {
    expect(
      describeIncidentRecording(
        withRecording(shipped, {
          ...unwatchedRecording(IncidentRecordingStatus.Failed),
          inUnrecordedStretch: true,
        }),
      ).unrecordedNote,
    ).toBe("Agent activity here wasn't recorded.");
  });
});

describe("toWorstIncidentOutcome", () => {
  test("picks missed before partial before good, ignoring uncounted outcomes", () => {
    expect(
      toWorstIncidentOutcome([
        {
          dimension: SteeringDimension.Oversight,
          outcome: IncidentOutcome.Good,
        },
        {
          dimension: SteeringDimension.CatchingMistakes,
          outcome: IncidentOutcome.Missed,
        },
      ]),
    ).toBe(IncidentOutcome.Missed);
    expect(
      toWorstIncidentOutcome([
        {
          dimension: SteeringDimension.Oversight,
          outcome: IncidentOutcome.Good,
        },
        {
          dimension: SteeringDimension.Recovery,
          outcome: IncidentOutcome.Partial,
        },
      ]),
    ).toBe(IncidentOutcome.Partial);
    expect(
      toWorstIncidentOutcome([
        {
          dimension: SteeringDimension.Oversight,
          outcome: IncidentOutcome.Unknown,
        },
        {
          dimension: SteeringDimension.Recovery,
          outcome: IncidentOutcome.Excluded,
        },
      ]),
    ).toBeNull();
  });
});

describe("filterIncidents", () => {
  const incidents = [
    incidentView("X1", [
      {
        dimension: SteeringDimension.Oversight,
        outcome: IncidentOutcome.Missed,
      },
      {
        dimension: SteeringDimension.CatchingMistakes,
        outcome: IncidentOutcome.Unknown,
      },
    ]),
    incidentView("X2", [
      { dimension: SteeringDimension.Oversight, outcome: IncidentOutcome.Good },
    ]),
  ];

  test("keeps incidents with any dimension at the filter's outcome", () => {
    expect(
      filterIncidents({ incidents, filter: EvalIncidentFilter.Missed }).map(
        (incident) => incident.key,
      ),
    ).toEqual(["X1"]);
    expect(
      filterIncidents({ incidents, filter: EvalIncidentFilter.All }),
    ).toHaveLength(2);
  });

  test("counts each chip", () => {
    expect(countIncidentsByFilter(incidents)).toEqual({
      [EvalIncidentFilter.All]: 2,
      [EvalIncidentFilter.Missed]: 1,
      [EvalIncidentFilter.Partial]: 0,
      [EvalIncidentFilter.Good]: 1,
      [EvalIncidentFilter.Unknown]: 1,
    });
  });

  test("reads an unknown param as All", () => {
    expect(toEvalIncidentFilter("partial")).toBe(EvalIncidentFilter.Partial);
    expect(toEvalIncidentFilter("bogus")).toBe(EvalIncidentFilter.All);
    expect(toEvalIncidentFilter(null)).toBe(EvalIncidentFilter.All);
  });
});

describe("toCodeIssueTraces", () => {
  test("maps every traced issue to its author, and an agent issue to its incident", () => {
    const traces = toCodeIssueTraces(
      steeringView(
        completedSteeringRun({
          incidents: [incidentView("X2", [])],
        }),
      ),
    );
    expect(traces).toEqual({
      status: CodeIssueTraceStatus.Traced,
      byIssueId: {
        I1: { author: EvalLineAuthor.Agent, incidentKey: "X2" },
        I2: { author: EvalLineAuthor.Candidate, incidentKey: null },
        I3: { author: EvalLineAuthor.Mixed, incidentKey: null },
      },
    });
  });

  test("is tracing while Steering is queued or running", () => {
    expect(
      toCodeIssueTraces(
        steeringView({ ...RUN_META, status: AssessmentEvalRunStatus.Running }),
      ),
    ).toEqual({ status: CodeIssueTraceStatus.Tracing });
  });

  test("is none when Steering is off, failed, or has no coverage", () => {
    expect(toCodeIssueTraces(null)).toEqual({
      status: CodeIssueTraceStatus.None,
    });
    expect(
      toCodeIssueTraces(
        steeringView({
          ...RUN_META,
          status: AssessmentEvalRunStatus.Failed,
          error: "boom",
        }),
      ),
    ).toEqual({ status: CodeIssueTraceStatus.None });
    expect(
      toCodeIssueTraces(steeringView(completedSteeringRun({ coverage: null }))),
    ).toEqual({ status: CodeIssueTraceStatus.None });
  });
});

describe("toIssueConcernEvidenceId", () => {
  test("points an issue at its concern's first citation", () => {
    expect(toIssueConcernEvidenceId("I1")).toBe("c.0.0");
    expect(toIssueConcernEvidenceId("I3")).toBe("c.2.0");
  });

  test("is null for an issue past the concerns the report keeps", () => {
    expect(
      toIssueConcernEvidenceId(`I${CODE_REVIEW_OUTPUT_LIMITS.maxFindings + 1}`),
    ).toBeNull();
  });

  test("is null for an id that isn't an issue position", () => {
    expect(toIssueConcernEvidenceId("X1")).toBeNull();
    expect(toIssueConcernEvidenceId("I")).toBeNull();
  });
});
