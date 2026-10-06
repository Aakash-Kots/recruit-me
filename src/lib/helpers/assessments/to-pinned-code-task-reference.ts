import { CODE_TASK_BUG_ID_PREFIX } from "@/lib/constants/code-task-types";
import { CodeTaskType } from "@/lib/enums/assessments";
import type {
  CodeTaskReference,
  CodeTaskReferenceSnapshot,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Bug ids follow authored order and are minted per attempt, as criterion ids are.
/** The grader reference an attempt pins at issue, with each bug given a short id. */
export function toPinnedCodeTaskReference(
  reference: CodeTaskReference | null,
): CodeTaskReferenceSnapshot | null {
  if (reference === null) return null;
  if (reference.type !== CodeTaskType.BugFix) return reference;
  return {
    type: reference.type,
    bugs: reference.bugs.map((bug, index) => ({
      id: `${CODE_TASK_BUG_ID_PREFIX}${index + 1}`,
      ...bug,
    })),
  };
}
