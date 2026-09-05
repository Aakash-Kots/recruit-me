import { PIPELINE_STAGE_POSITION_STEP } from "@/lib/constants/pipelines";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Positions are recomputed from the submitted order rather than nudged, because
// the editor sends the whole list and a nudge would have to reason about gaps.
/** Stamp each stage with its position, spaced so a later insert has room. */
export function repositionStages<T extends object>(
  stages: T[],
): (T & { position: number })[] {
  return stages.map((stage, index) => ({
    ...stage,
    position: (index + 1) * PIPELINE_STAGE_POSITION_STEP,
  }));
}
