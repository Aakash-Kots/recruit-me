import { CodeTaskType } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Rows from before task types carry null, and were all general coding tasks.
/** The task type a code assessment behaves as, reading null as General. */
export function resolveCodeTaskType(value: CodeTaskType | null): CodeTaskType {
  return value ?? CodeTaskType.General;
}
