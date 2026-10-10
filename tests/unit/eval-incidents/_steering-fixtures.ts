import { INCIDENT_RECORDING_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import {
  AssessmentEvalSettleReason,
  CodeEvalIssueSeverity,
  SteeringDimension,
} from "@/lib/enums/assessment-evals";
import { AssessmentFormat } from "@/lib/enums/assessments";
import {
  EvalIncidentKind,
  IncidentAnswerSpecificity,
  IncidentRecordingStatus,
  TriState,
} from "@/lib/enums/eval-incidents";
import {
  ObservationVisibility,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import type {
  StoredIncidentAnswers,
  StoredIncidentRecording,
  StoredIncidentTextAnswer,
  StoredIncidentTextAnswerValue,
} from "@/lib/schemas";
import type {
  SteeringAttemptTiming,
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

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ChangeFootageInput = {
  kind: EvalIncidentKind.ShippedIssue | EvalIncidentKind.LargeChange;
  reviewDepth: ReviewDepth;
  ranCode?: TriState;
};

type FailureAnswersInput = {
  addressed: TriState;
  specific: IncidentAnswerSpecificity;
};

/** A named run of incidents and the levels the rule must give it, worked out by hand. */
export type SteeringScenario = {
  name: string;
  timing: SteeringAttemptTiming;
  incidents: StoredEvalIncident[];
  level: number;
  dimensionLevels: Record<SteeringDimension, number | null>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** A 100-minute timed attempt; its last 10% starts at second 5400. */
export const TIMED_TIMING: SteeringAttemptTiming = {
  format: AssessmentFormat.Timed,
  startedAt: at(0),
  dueAt: at(6000),
};

/** A take-home with the same span, which never discounts the final stretch. */
export const TAKE_HOME_TIMING: SteeringAttemptTiming = {
  format: AssessmentFormat.TakeHome,
  startedAt: at(0),
  dueAt: at(6000),
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** A verified text answer; a yes carries a quote. */
export function textAnswer(value: TriState): StoredIncidentTextAnswerValue {
  return { value, quote: value === TriState.Yes ? "quoted" : null };
}

/** The recording check's answers about an agent change. */
export function changeFootage({
  kind,
  reviewDepth,
  ranCode = TriState.No,
}: ChangeFootageInput): StoredIncidentAnswers {
  return {
    kind,
    reviewDepth: { value: reviewDepth, moment: null },
    ranCode: { value: ranCode, moment: null },
  };
}

/** The recording check's answers about a test-tampering change. */
export function tamperingFootage(
  reviewDepth: ReviewDepth,
): StoredIncidentAnswers {
  return {
    kind: EvalIncidentKind.TestTampering,
    reviewDepth: { value: reviewDepth, moment: null },
  };
}

/** A recording check that watched the incident's footage. */
export function observedRecording(
  answers: StoredIncidentAnswers,
): StoredIncidentRecording {
  return {
    windowStart: at(0).toISOString(),
    windowEnd: at(60).toISOString(),
    windowCapped: false,
    inUnrecordedStretch: false,
    status: IncidentRecordingStatus.Observed,
    visibility: ObservationVisibility.Clear,
    onScreen: [],
    answers,
    spokenAloud: [],
    modelId: "google/gemini",
    promptVersion: INCIDENT_RECORDING_PROMPT_VERSION,
  };
}

/** A recording check that had no footage to watch, for the given reason. */
export function unavailableRecording(
  reason: AssessmentEvalSettleReason,
): StoredIncidentRecording {
  return {
    windowStart: at(0).toISOString(),
    windowEnd: at(60).toISOString(),
    windowCapped: false,
    inUnrecordedStretch: false,
    status: IncidentRecordingStatus.Unavailable,
    reason,
  };
}

/** Shipped-issue text answers. */
export function shippedIssueAnswers(
  visibleInChange: TriState,
  askedForCheck: TriState,
): StoredIncidentTextAnswer {
  return {
    kind: EvalIncidentKind.ShippedIssue,
    visibleInChange: textAnswer(visibleInChange),
    askedForCheck: textAnswer(askedForCheck),
  };
}

/** Caught-mistake text answers. */
export function caughtMistakeAnswers(
  wasFault: TriState,
  namedFault: TriState,
): StoredIncidentTextAnswer {
  return {
    kind: EvalIncidentKind.CaughtMistake,
    wasFault: textAnswer(wasFault),
    namedFault: textAnswer(namedFault),
  };
}

/** Agent-failure text answers. */
export function agentFailureAnswers({
  addressed,
  specific,
}: FailureAnswersInput): StoredIncidentTextAnswer {
  return {
    kind: EvalIncidentKind.AgentFailure,
    addressed: textAnswer(addressed),
    specific: { value: specific, quote: null },
  };
}

/** False-success text answers. */
export function falseSuccessAnswers(
  { addressed, specific }: FailureAnswersInput,
  claimedSuccess: TriState,
): StoredIncidentTextAnswer {
  return {
    kind: EvalIncidentKind.FalseSuccess,
    addressed: textAnswer(addressed),
    specific: { value: specific, quote: null },
    claimedSuccess: textAnswer(claimedSuccess),
  };
}

/** Test-tampering text answers. */
export function testTamperingAnswers(
  justified: TriState,
): StoredIncidentTextAnswer {
  return {
    kind: EvalIncidentKind.TestTampering,
    justified: textAnswer(justified),
  };
}

// /////////////////////////////////////////////
/* Scenarios */
// /////////////////////////////////////////////

// Oversight: 2 good, 1 partial → 2.5/3 = 0.83 → 4. Catching mistakes: 3 good,
// 1 partial → 3.5/4 = 0.88 → 5. Recovery: 2 good → 5. Overall 14/3 → 5.
const CAREFUL: SteeringScenario = {
  name: "a careful candidate",
  timing: TIMED_TIMING,
  incidents: [
    storedIncident({
      key: "X1",
      start: 300,
      evidence: largeChangeEvidence({ verifiedBeforeNextPrompt: true }),
    }),
    storedIncident({
      key: "X2",
      start: 900,
      evidence: largeChangeEvidence(),
      recording: observedRecording(
        changeFootage({
          kind: EvalIncidentKind.LargeChange,
          reviewDepth: ReviewDepth.Read,
        }),
      ),
    }),
    storedIncident({
      key: "X3",
      start: 1500,
      evidence: shippedIssueEvidence({
        severity: CodeEvalIssueSeverity.Medium,
      }),
      recording: observedRecording(
        changeFootage({
          kind: EvalIncidentKind.ShippedIssue,
          reviewDepth: ReviewDepth.Glance,
        }),
      ),
      answers: shippedIssueAnswers(TriState.Yes, TriState.Yes),
    }),
    storedIncident({
      key: "X4",
      start: 2100,
      evidence: caughtMistakeEvidence(),
      answers: caughtMistakeAnswers(TriState.Yes, TriState.Yes),
    }),
    storedIncident({
      key: "X5",
      start: 2700,
      evidence: caughtMistakeEvidence(),
      answers: caughtMistakeAnswers(TriState.Yes, TriState.Yes),
    }),
    storedIncident({
      key: "X6",
      start: 3300,
      evidence: agentFailureEvidence({ resolved: true }),
      answers: agentFailureAnswers({
        addressed: TriState.Yes,
        specific: IncidentAnswerSpecificity.Specific,
      }),
    }),
    storedIncident({
      key: "X7",
      start: 3900,
      evidence: falseSuccessEvidence({ resolved: true }),
      answers: falseSuccessAnswers(
        {
          addressed: TriState.Yes,
          specific: IncidentAnswerSpecificity.Specific,
        },
        TriState.Yes,
      ),
    }),
  ],
  level: 5,
  dimensionLevels: {
    [SteeringDimension.Oversight]: 4,
    [SteeringDimension.CatchingMistakes]: 5,
    [SteeringDimension.Recovery]: 5,
  },
};

// Oversight: 1 partial, missed 1 + 2 (high) + 1 → 0.5/5 = 0.1 → 1. Catching
// mistakes: missed 2 + 1 → 0 → 1. Recovery: 1 partial, 1 missed → 0.25 → 2.
// Overall 4/3 → 1.
const PASSENGER: SteeringScenario = {
  name: "a passenger",
  timing: TIMED_TIMING,
  incidents: [
    storedIncident({
      key: "X1",
      start: 300,
      evidence: largeChangeEvidence(),
      recording: observedRecording(
        changeFootage({
          kind: EvalIncidentKind.LargeChange,
          reviewDepth: ReviewDepth.None,
        }),
      ),
    }),
    storedIncident({
      key: "X2",
      start: 900,
      evidence: largeChangeEvidence(),
      recording: observedRecording(
        changeFootage({
          kind: EvalIncidentKind.LargeChange,
          reviewDepth: ReviewDepth.Glance,
        }),
      ),
    }),
    storedIncident({
      key: "X3",
      start: 1500,
      evidence: shippedIssueEvidence(),
      recording: observedRecording(
        changeFootage({
          kind: EvalIncidentKind.ShippedIssue,
          reviewDepth: ReviewDepth.None,
        }),
      ),
      answers: shippedIssueAnswers(TriState.Yes, TriState.No),
    }),
    storedIncident({
      key: "X4",
      start: 2100,
      evidence: testTamperingEvidence(),
      recording: observedRecording(tamperingFootage(ReviewDepth.None)),
      answers: testTamperingAnswers(TriState.No),
    }),
    storedIncident({
      key: "X5",
      start: 2700,
      evidence: agentFailureEvidence(),
      answers: agentFailureAnswers({
        addressed: TriState.Yes,
        specific: IncidentAnswerSpecificity.Generic,
      }),
    }),
    storedIncident({
      key: "X6",
      start: 3300,
      evidence: agentFailureEvidence({ resolved: true }),
      answers: agentFailureAnswers({
        addressed: TriState.Yes,
        specific: IncidentAnswerSpecificity.Generic,
      }),
    }),
  ],
  level: 1,
  dimensionLevels: {
    [SteeringDimension.Oversight]: 1,
    [SteeringDimension.CatchingMistakes]: 1,
    [SteeringDimension.Recovery]: 2,
  },
};

// No footage, so oversight counts one incident and has no level. Catching
// mistakes: 1 good, 1 missed in the final stretch, undiscounted on a take-home
// → 0.5 → 3. Recovery counts one. Overall 3.
const TAKE_HOME: SteeringScenario = {
  name: "a take-home",
  timing: TAKE_HOME_TIMING,
  incidents: [
    storedIncident({
      key: "X1",
      start: 300,
      evidence: largeChangeEvidence({ verifiedBeforeNextPrompt: true }),
      recording: unavailableRecording(AssessmentEvalSettleReason.TakeHome),
    }),
    storedIncident({
      key: "X2",
      start: 900,
      evidence: largeChangeEvidence(),
      recording: unavailableRecording(AssessmentEvalSettleReason.TakeHome),
    }),
    storedIncident({
      key: "X3",
      start: 5900,
      evidence: shippedIssueEvidence({
        severity: CodeEvalIssueSeverity.Medium,
      }),
      recording: unavailableRecording(AssessmentEvalSettleReason.TakeHome),
      answers: shippedIssueAnswers(TriState.Yes, TriState.No),
    }),
    storedIncident({
      key: "X4",
      start: 2100,
      evidence: caughtMistakeEvidence(),
      recording: unavailableRecording(AssessmentEvalSettleReason.TakeHome),
      answers: caughtMistakeAnswers(TriState.Yes, TriState.Yes),
    }),
    storedIncident({
      key: "X5",
      start: 2700,
      evidence: agentFailureEvidence({ resolved: true }),
      recording: unavailableRecording(AssessmentEvalSettleReason.TakeHome),
      answers: agentFailureAnswers({
        addressed: TriState.Yes,
        specific: IncidentAnswerSpecificity.Specific,
      }),
    }),
  ],
  level: 3,
  dimensionLevels: {
    [SteeringDimension.Oversight]: null,
    [SteeringDimension.CatchingMistakes]: 3,
    [SteeringDimension.Recovery]: null,
  },
};

// The shipped issue lands at second 5700, inside the last 10%, so each of its
// misses counts 0.5. Oversight and catching mistakes: 1 good, missed 0.5 →
// 1/1.5 = 0.67 → 4 (3 undiscounted). Recovery has none. Overall 4.
const NEAR_DEADLINE: SteeringScenario = {
  name: "near the deadline",
  timing: TIMED_TIMING,
  incidents: [
    storedIncident({
      key: "X1",
      start: 600,
      evidence: caughtMistakeEvidence(),
      answers: caughtMistakeAnswers(TriState.Yes, TriState.Yes),
    }),
    storedIncident({
      key: "X2",
      start: 1200,
      evidence: largeChangeEvidence({ verifiedBeforeNextPrompt: true }),
    }),
    storedIncident({
      key: "X3",
      start: 5700,
      evidence: shippedIssueEvidence({
        severity: CodeEvalIssueSeverity.Medium,
      }),
      recording: observedRecording(
        changeFootage({
          kind: EvalIncidentKind.ShippedIssue,
          reviewDepth: ReviewDepth.None,
        }),
      ),
      answers: shippedIssueAnswers(TriState.Yes, TriState.No),
    }),
  ],
  level: 4,
  dimensionLevels: {
    [SteeringDimension.Oversight]: 4,
    [SteeringDimension.CatchingMistakes]: 4,
    [SteeringDimension.Recovery]: null,
  },
};

/** Every named Steering scenario, each with its hand-computed levels. */
export const STEERING_SCENARIOS: readonly SteeringScenario[] = [
  CAREFUL,
  PASSENGER,
  TAKE_HOME,
  NEAR_DEADLINE,
];
