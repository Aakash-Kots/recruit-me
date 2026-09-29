import {
  TIMED_ASSESSMENT_DEMO_DEFAULT_SCENARIO,
  TIMED_ASSESSMENT_DEMO_ENVIRONMENTS,
  TIMED_ASSESSMENT_DEMO_FLAG_OFF,
  TIMED_ASSESSMENT_DEMO_FLAG_ON,
} from "@/lib/constants/timed-assessment-demo";
import {
  TimedAssessmentDemoParam,
  TimedAssessmentDemoStage,
  TimedAssessmentDemoTimeLeft,
} from "@/lib/enums/timed-assessment-demo";
import type {
  TimedAssessmentDemoScenario,
  TimedAssessmentDemoSearchParams,
} from "@/lib/types/timed-assessment-demo";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readFlag(
  value: string | string[] | undefined,
  fallback: boolean,
): boolean {
  if (value === TIMED_ASSESSMENT_DEMO_FLAG_ON) return true;
  if (value === TIMED_ASSESSMENT_DEMO_FLAG_OFF) return false;
  return fallback;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A missing, repeated, or hand-mangled param keeps the default for that field
// rather than failing the page.
/** Read the dev timed-assessment demo's scenario from its search params. */
export function toTimedAssessmentDemoScenario(
  searchParams: TimedAssessmentDemoSearchParams,
): TimedAssessmentDemoScenario {
  const fallback = TIMED_ASSESSMENT_DEMO_DEFAULT_SCENARIO;
  return {
    stage:
      Object.values(TimedAssessmentDemoStage).find(
        (stage) => stage === searchParams[TimedAssessmentDemoParam.Stage],
      ) ?? fallback.stage,
    timeLeft:
      Object.values(TimedAssessmentDemoTimeLeft).find(
        (timeLeft) =>
          timeLeft === searchParams[TimedAssessmentDemoParam.TimeLeft],
      ) ?? fallback.timeLeft,
    environment:
      TIMED_ASSESSMENT_DEMO_ENVIRONMENTS.find(
        (environment) =>
          environment === searchParams[TimedAssessmentDemoParam.Environment],
      ) ?? fallback.environment,
    isRecorded: readFlag(
      searchParams[TimedAssessmentDemoParam.Recording],
      fallback.isRecorded,
    ),
    hasFollowUp: readFlag(
      searchParams[TimedAssessmentDemoParam.FollowUp],
      fallback.hasFollowUp,
    ),
    hasAiKey: readFlag(
      searchParams[TimedAssessmentDemoParam.AiKey],
      fallback.hasAiKey,
    ),
  };
}
