import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import type { SimulationExercise } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Keys are sorted so the editor's state and the server's parsed copy, which
// can list the same fields in different orders, hash the same.
/** A JSON value serialised with every object's keys in sorted order. */
function toCanonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => toCanonicalJson(entry)).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const fields = Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(
        ([key, entry]) => `${JSON.stringify(key)}:${toCanonicalJson(entry)}`,
      );
    return `{${fields.join(",")}}`;
  }
  return JSON.stringify(value);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A stable fingerprint of an exercise, so a Test call can be matched to the edit it heard. */
export function hashSimulationExercise(
  exercise: SimulationExercise,
): Promise<string> {
  return toSha256Hex(toCanonicalJson(exercise));
}
