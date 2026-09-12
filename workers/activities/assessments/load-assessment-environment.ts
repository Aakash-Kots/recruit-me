import type { AssessmentEnvironment } from "@/lib/enums/assessments";
import { loadAssessmentEnvironment } from "@/server/services/assessments/load-assessment-environment";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAssessmentEnvironmentActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The string enum value is JSON-safe, so it crosses the step boundary intact and
// the workflow can branch the late-telemetry wait on it.
/** Read an assessment's environment so the freeze path knows whether to roll up. */
export async function executeLoadAssessmentEnvironmentActivity({
  assessmentId,
}: LoadAssessmentEnvironmentActivityInput): Promise<AssessmentEnvironment> {
  try {
    return await loadAssessmentEnvironment({ assessmentId });
  } catch (error) {
    throw toInngestError(error);
  }
}
