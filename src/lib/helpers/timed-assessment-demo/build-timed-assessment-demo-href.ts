import {
  TIMED_ASSESSMENT_DEMO_FLAG_OFF,
  TIMED_ASSESSMENT_DEMO_FLAG_ON,
} from "@/lib/constants/timed-assessment-demo";
import { AppRoute } from "@/lib/enums/routes";
import { TimedAssessmentDemoParam } from "@/lib/enums/timed-assessment-demo";
import type { TimedAssessmentDemoScenario } from "@/lib/types/timed-assessment-demo";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The dev timed-assessment demo's path for a scenario, every field spelled out. */
export function buildTimedAssessmentDemoHref(
  scenario: TimedAssessmentDemoScenario,
): string {
  const toFlag = (isOn: boolean) =>
    isOn ? TIMED_ASSESSMENT_DEMO_FLAG_ON : TIMED_ASSESSMENT_DEMO_FLAG_OFF;
  const params = new URLSearchParams({
    [TimedAssessmentDemoParam.Stage]: scenario.stage,
    [TimedAssessmentDemoParam.TimeLeft]: scenario.timeLeft,
    [TimedAssessmentDemoParam.Environment]: scenario.environment,
    [TimedAssessmentDemoParam.Recording]: toFlag(scenario.isRecorded),
    [TimedAssessmentDemoParam.FollowUp]: toFlag(scenario.hasFollowUp),
    [TimedAssessmentDemoParam.AiKey]: toFlag(scenario.hasAiKey),
  });
  return `${AppRoute.TimedAssessmentDemo}?${params.toString()}`;
}
