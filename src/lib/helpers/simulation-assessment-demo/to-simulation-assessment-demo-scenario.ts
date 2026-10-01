import { SIMULATION_ASSESSMENT_DEMO_DEFAULT_SCENARIO } from "@/lib/constants/simulation-assessment-demo";
import {
  SimulationAssessmentDemoCall,
  SimulationAssessmentDemoParam,
  SimulationAssessmentDemoStage,
} from "@/lib/enums/simulation-assessment-demo";
import type {
  SimulationAssessmentDemoScenario,
  SimulationAssessmentDemoSearchParams,
} from "@/lib/types/simulation-assessment-demo";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A missing, repeated, or hand-mangled param keeps the default for that field
// rather than failing the page.
/** Read the dev simulation demo's scenario from its search params. */
export function toSimulationAssessmentDemoScenario(
  searchParams: SimulationAssessmentDemoSearchParams,
): SimulationAssessmentDemoScenario {
  const fallback = SIMULATION_ASSESSMENT_DEMO_DEFAULT_SCENARIO;
  return {
    stage:
      Object.values(SimulationAssessmentDemoStage).find(
        (stage) => stage === searchParams[SimulationAssessmentDemoParam.Stage],
      ) ?? fallback.stage,
    call:
      Object.values(SimulationAssessmentDemoCall).find(
        (call) => call === searchParams[SimulationAssessmentDemoParam.Call],
      ) ?? fallback.call,
  };
}
