import { AssessmentKind } from "@/lib/enums/assessments";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import type {
  AssessmentKindFields,
  StoredAssessmentKindColumns,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The table checks keep kind and environment in step, so a mismatch here means
// the row was written around them; failing loudly beats guessing an environment.
/** Read a row's kind and environment back as one union a caller can narrow on `kind`. */
export function toAssessmentKindFields({
  kind,
  environment,
}: StoredAssessmentKindColumns): AssessmentKindFields {
  const storedEnvironment = toAssessmentEnvironment(environment);
  if (kind === AssessmentKind.Code && storedEnvironment !== null) {
    return { kind: AssessmentKind.Code, environment: storedEnvironment };
  }
  if (kind === AssessmentKind.Simulation && storedEnvironment === null) {
    return { kind: AssessmentKind.Simulation, environment: null };
  }
  throw new AssessmentKindMismatchError(
    `Assessment kind "${kind}" does not match its environment`,
  );
}
