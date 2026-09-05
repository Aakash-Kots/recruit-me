import { PipelineStatus } from "@/lib/enums/pipelines";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored pipeline status back as the enum, defaulting to open. */
export function toPipelineStatus(value: string): PipelineStatus {
  return (
    Object.values(PipelineStatus).find((entry) => entry === value) ??
    PipelineStatus.Open
  );
}
