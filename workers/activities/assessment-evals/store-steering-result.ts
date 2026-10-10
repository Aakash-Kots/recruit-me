import type { StoreSteeringResultInput } from "@/lib/types/eval-incidents";
import { storeSteeringResult } from "@/server/services/eval-incidents/store-steering-result";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Store a levelled Steering run's result and announce it. */
export async function executeStoreSteeringResultActivity(
  input: StoreSteeringResultInput,
): Promise<void> {
  try {
    await storeSteeringResult(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
