import { PipelineRole } from "@/lib/enums/pipelines";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Null is a row the role backfill has not reached yet, which renders like any
// pipeline nobody has classified.
/** Read a stored pipeline role back as the enum, defaulting to general. */
export function toPipelineRole(value: string | null): PipelineRole {
  return (
    Object.values(PipelineRole).find((entry) => entry === value) ??
    PipelineRole.General
  );
}
