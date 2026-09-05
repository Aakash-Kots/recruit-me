import { PipelineStageKind } from "@/lib/enums/pipelines";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored stage kind back as the enum, treating anything unknown as custom. */
export function toPipelineStageKind(value: string): PipelineStageKind {
  return (
    Object.values(PipelineStageKind).find((entry) => entry === value) ??
    PipelineStageKind.Custom
  );
}
