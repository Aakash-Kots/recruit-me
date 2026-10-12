import { STEERING_DIMENSIONS } from "@/lib/constants/assessment-evals";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { AssessmentFormat } from "@/lib/enums/assessments";
import type {
  CohortCandidateInput,
  CohortEvalRun,
  CohortSteeringResult,
  EfficiencyInput,
} from "@/lib/types/ranking";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What a test sets on one candidate; everything else takes a neutral default. */
export type CohortCandidateOverrides = Partial<
  Omit<CohortCandidateInput, "efficiency">
> & {
  id: string;
  efficiency?: Partial<EfficiencyInput>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SUBMITTED_AT = new Date("2026-10-10T10:00:00Z");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A completed run for an eval, fresh unless told otherwise. */
export function buildCompletedRun(
  entry: AssessmentEval,
  overrides: Partial<CohortEvalRun> = {},
): CohortEvalRun {
  return {
    eval: entry,
    status: AssessmentEvalRunStatus.Completed,
    isPromptStale: false,
    isUpstreamChanged: false,
    ...overrides,
  };
}

/** A Steering result whose three dimensions all score the same, with no unknowns. */
export function buildSteering(
  weightedScore: number,
  overrides: Partial<CohortSteeringResult> = {},
): CohortSteeringResult {
  return {
    dimensions: STEERING_DIMENSIONS.map(({ key }) => ({
      key,
      level: 3,
      weightedScore,
      counted: 4,
      unknown: 0,
    })),
    isCostCapReached: false,
    ...overrides,
  };
}

/** A submitted take-home candidate with completed Code and Steering runs and no results. */
export function buildCohortCandidate(
  overrides: CohortCandidateOverrides,
): CohortCandidateInput {
  const { id, efficiency, ...rest } = overrides;
  return {
    assessmentId: `assessment-${id}`,
    roleCandidateId: `candidate-${id}`,
    pinnedEvals: [AssessmentEval.Code, AssessmentEval.Steering],
    runs: [
      buildCompletedRun(AssessmentEval.Code),
      buildCompletedRun(AssessmentEval.Steering),
    ],
    code: null,
    steering: null,
    criterionVerdicts: [],
    ...rest,
    efficiency: {
      format: AssessmentFormat.TakeHome,
      timeLimitMinutes: null,
      startedAt: null,
      submittedAt: SUBMITTED_AT,
      collectionReason: null,
      aiKeyProviders: [],
      aiSpentNanoUsd: 0,
      metrics: null,
      ...efficiency,
    },
  };
}
