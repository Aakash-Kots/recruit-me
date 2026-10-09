import type { ObserveIncidentClipInput } from "@/lib/types/eval-incidents";
import { observeIncidentClip } from "@/server/services/eval-incidents/observe-incident-clip";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Watch one incident clip and store what it shows on each of its incidents. */
export async function executeObserveIncidentClipActivity(
  input: ObserveIncidentClipInput,
): Promise<void> {
  try {
    await observeIncidentClip(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
