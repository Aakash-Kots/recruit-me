import type {
  StoredObservationStep,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Every observed window's steps as one time-ordered list. */
export function listObservedSteps(
  observations: readonly StoredWindowObservation[],
): StoredObservationStep[] {
  return observations
    .flatMap((observation) => observation.steps)
    .toSorted((left, right) => Date.parse(left.startedAt) - Date.parse(right.startedAt));
}
