import { CodeTaskType } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored task type back as the enum, keeping null as null. */
export function toCodeTaskType(value: string | null): CodeTaskType | null {
  return Object.values(CodeTaskType).find((entry) => entry === value) ?? null;
}
