import { SimulationAssessmentDemoParam } from "@/lib/enums/simulation-assessment-demo";
import { AppRoute } from "@/lib/enums/routes";
import type { SimulationAssessmentDemoScenario } from "@/lib/types/simulation-assessment-demo";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The dev simulation demo's path for a scenario, every field spelled out. */
export function buildSimulationAssessmentDemoHref(
  scenario: SimulationAssessmentDemoScenario,
): string {
  const params = new URLSearchParams({
    [SimulationAssessmentDemoParam.Stage]: scenario.stage,
    [SimulationAssessmentDemoParam.Call]: scenario.call,
  });
  return `${AppRoute.SimulationAssessmentDemo}?${params.toString()}`;
}
