import { AssessmentKind, CodeTaskType } from "@/lib/enums/assessments";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import type { AssertCodeTaskReferenceMatchesInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Refuse a grader reference that doesn't belong to the assessment's kind and task type. */
export function assertCodeTaskReferenceMatches({
  kind,
  codeTaskType,
  codeTaskReference,
}: AssertCodeTaskReferenceMatchesInput): void {
  if (codeTaskReference === null) return;
  if (kind !== AssessmentKind.Code) {
    throw new AssessmentKindMismatchError(
      "A job simulation has no grader reference",
    );
  }
  const resolvedType = resolveCodeTaskType(codeTaskType);
  if (resolvedType === CodeTaskType.General) {
    throw new AssessmentKindMismatchError(
      "A general task has no grader reference",
    );
  }
  if (codeTaskReference.type !== resolvedType) {
    throw new AssessmentKindMismatchError(
      "The grader reference is for a different task type",
    );
  }
}
