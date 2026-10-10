import type {
  NarrateSteeringInput,
  NarratedSteering,
} from "@/lib/types/eval-incidents";
import { narrateSteering } from "@/server/services/eval-incidents/narrate-steering";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Write the prose around a run's levels. */
export async function executeNarrateSteeringActivity(
  input: NarrateSteeringInput,
): Promise<NarratedSteering> {
  try {
    return await narrateSteering(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
