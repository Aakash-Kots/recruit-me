import { toCanonicalJson } from "@/lib/helpers/common/to-canonical-json";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import type { SimulationExercise } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A stable fingerprint of an exercise, so a Test call can be matched to the edit it heard. */
export function hashSimulationExercise(
  exercise: SimulationExercise,
): Promise<string> {
  return toSha256Hex(toCanonicalJson(exercise));
}
