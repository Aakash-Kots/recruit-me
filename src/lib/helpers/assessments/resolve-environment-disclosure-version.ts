import {
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
} from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Both the acceptance screen and the accept service call this, so what a
// candidate is shown and what is stamped on their row cannot drift.
/** The disclosure version an assessment in this environment is accepted under. */
export function resolveEnvironmentDisclosureVersion(
  environment: AssessmentEnvironment,
): AssessmentDisclosureVersion {
  switch (environment) {
    case AssessmentEnvironment.Local:
      return AssessmentDisclosureVersion.V1;
    case AssessmentEnvironment.Workbench:
      return AssessmentDisclosureVersion.V2;
    case AssessmentEnvironment.OwnHarness:
      return AssessmentDisclosureVersion.V7;
  }
}
