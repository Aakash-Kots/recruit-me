import { RecordingGapReason } from "@/lib/enums/assessment-recordings";
import {
  DecisionPointOutcome,
  DecisionPointSource,
  ObservationVisibility,
  ObservedActivity,
  ObservedApp,
  ObservedDecisionOutcome,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import type { StampedRecordingGap } from "@/lib/types/assessment-recordings";
import type {
  StoredObservationStep,
  StoredObservedDecision,
  StoredUnhookedAgentMoment,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";
import { at } from "./_recording-observation-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StepInput = {
  key: string;
  /** Seconds after the fixture epoch. */
  start: number;
  end: number;
  activity: ObservedActivity;
  app?: ObservedApp;
  description?: string;
};

type DecisionInput = {
  key: string;
  /** Seconds after the fixture epoch the agent asked. */
  asked: number;
  /** Seconds after the fixture epoch it was answered; null when it never was. */
  answered?: number | null;
  source?: DecisionPointSource;
  reviewDepth: ReviewDepth | null;
  outcome?: ObservedDecisionOutcome;
  telemetryOutcome?: DecisionPointOutcome | null;
  latencyMs?: number | null;
};

type MomentInput = {
  key: string;
  seconds: number;
  reviewDepth: ReviewDepth;
};

type ObservationInput = {
  ordinal: number;
  start: number;
  end: number;
  steps?: StoredObservationStep[];
  decisions?: StoredObservedDecision[];
  unhookedAgentMoments?: StoredUnhookedAgentMoment[];
};

type GapInput = {
  start: number;
  end: number;
  reason?: RecordingGapReason;
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** The ISO instant a number of seconds after the fixture epoch. */
export function iso(seconds: number): string {
  return at(seconds).toISOString();
}

/** One observed step, in the editor unless told otherwise. */
export function step({
  key,
  start,
  end,
  activity,
  app = ObservedApp.Editor,
  description = `step ${key}`,
}: StepInput): StoredObservationStep {
  return {
    key,
    startedAt: iso(start),
    endedAt: iso(end),
    app,
    activity,
    description,
  };
}

/** One observed decision; an approved edit prompt answered a second later unless told otherwise. */
export function decision({
  key,
  asked,
  answered = asked + 1,
  source = DecisionPointSource.Edit,
  reviewDepth,
  outcome = ObservedDecisionOutcome.Approved,
  telemetryOutcome = source === DecisionPointSource.PostTurnReview
    ? null
    : DecisionPointOutcome.Applied,
  latencyMs = answered === null ? null : (answered - asked) * 1_000,
}: DecisionInput): StoredObservedDecision {
  return {
    key,
    decisionKey: `D${key}`,
    source,
    askedAt: iso(asked),
    answeredAt: answered === null ? null : iso(answered),
    latencyMs,
    truncated: answered === null,
    telemetryOutcome,
    toolName: source === DecisionPointSource.PostTurnReview ? null : "Edit",
    paths: ["src/app.ts"],
    reviewDepth,
    outcome,
    onScreen: reviewDepth === null ? null : "the diff",
  };
}

/** One agent moment no hook reported. */
export function unhookedMoment({
  key,
  seconds,
  reviewDepth,
}: MomentInput): StoredUnhookedAgentMoment {
  return {
    key,
    at: iso(seconds),
    tool: "Bash",
    reviewDepth,
    description: "ran a command",
  };
}

/** One clearly visible window's observation. */
export function observation({
  ordinal,
  start,
  end,
  steps = [],
  decisions = [],
  unhookedAgentMoments = [],
}: ObservationInput): StoredWindowObservation {
  return {
    windowKey: `seg_${ordinal}`,
    windowOrdinal: ordinal,
    startedAt: iso(start),
    endedAt: iso(end),
    promptVersion: 1,
    visibility: ObservationVisibility.Clear,
    steps,
    decisions,
    unhookedAgentMoments,
    saidAloud: [],
    notable: [],
  };
}

/** One stamped recording gap, the share stopped unless told otherwise. */
export function gap({
  start,
  end,
  reason = RecordingGapReason.ShareStopped,
}: GapInput): StampedRecordingGap {
  return { startedAt: iso(start), endedAt: iso(end), reason };
}
