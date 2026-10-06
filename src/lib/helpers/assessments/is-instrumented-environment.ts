import { AssessmentEnvironment } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whether an environment's behavioral telemetry flows through the capture pipeline; a simulation has none. */
export function isInstrumentedEnvironment(
  environment: AssessmentEnvironment | null,
): boolean {
  return environment === AssessmentEnvironment.OwnHarness;
}
