import { AssessmentEnvironment } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The workbench observes the candidate inside our sandbox; own-harness has the
// candidate's harness report itself. Both feed the same telemetry pipeline, so
// every gate that lets workbench rows flow must let own-harness rows flow too.
/** Whether an environment's behavioral telemetry flows through the workbench pipeline; a simulation has none. */
export function isInstrumentedEnvironment(
  environment: AssessmentEnvironment | null,
): boolean {
  return (
    environment === AssessmentEnvironment.Workbench ||
    environment === AssessmentEnvironment.OwnHarness
  );
}
