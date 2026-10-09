import type {
  CheckedIncidentFootage,
  IncidentRecordingCheckInput,
} from "@/lib/types/eval-incidents";
import { checkIncidentFootage } from "@/server/services/eval-incidents/check-incident-footage";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Decide whether a Steering attempt's recording can be watched, marking every incident unavailable when not. */
export async function executeCheckIncidentFootageActivity(
  input: Omit<IncidentRecordingCheckInput, "assessmentId">,
): Promise<CheckedIncidentFootage> {
  try {
    return await checkIncidentFootage(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
