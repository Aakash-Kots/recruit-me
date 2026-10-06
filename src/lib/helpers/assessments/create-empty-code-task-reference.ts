import { CodeTaskType } from "@/lib/enums/assessments";
import type { CodeTaskReference } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A bug fix starts with one blank bug so the form opens on something to fill in.
/** A blank grader reference for the task type, or null when the type has none. */
export function createEmptyCodeTaskReference(
  codeTaskType: CodeTaskType,
): CodeTaskReference | null {
  switch (codeTaskType) {
    case CodeTaskType.BugFix:
      return {
        type: codeTaskType,
        bugs: [{ symptom: "", rootCause: "", location: "", reproCommand: "" }],
      };
    case CodeTaskType.Refactor:
      return { type: codeTaskType, preserve: "", smell: "", testCommand: "" };
    case CodeTaskType.Performance:
      return {
        type: codeTaskType,
        metric: "",
        baseline: "",
        target: "",
        benchmarkCommand: "",
      };
    case CodeTaskType.ExtendCodebase:
      return { type: codeTaskType, conventions: "", expectedAreas: [] };
    case CodeTaskType.Greenfield:
      return { type: codeTaskType, designPoints: [] };
    case CodeTaskType.General:
      return null;
    default: {
      const unhandled: never = codeTaskType;
      throw new Error(`Unhandled code task type: ${String(unhandled)}`);
    }
  }
}
