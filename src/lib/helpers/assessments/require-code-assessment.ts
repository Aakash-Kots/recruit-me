import { AssessmentKind } from "@/lib/enums/assessments";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import type {
  CodeAssessmentKindFields,
  StoredAssessmentKindColumns,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Narrow a row to a code assessment, with its environment, or throw for any other kind. */
export function requireCodeAssessment(
  columns: StoredAssessmentKindColumns,
): CodeAssessmentKindFields {
  const fields = toAssessmentKindFields(columns);
  if (fields.kind !== AssessmentKind.Code) {
    throw new AssessmentKindMismatchError();
  }
  return fields;
}
