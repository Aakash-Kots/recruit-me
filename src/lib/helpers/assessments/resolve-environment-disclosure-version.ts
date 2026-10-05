import {
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
} from "@/lib/enums/assessments";
import type { ResolveEnvironmentDisclosureVersionInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Both the acceptance screen and the accept service call this, so what a
// candidate is shown and what is stamped on their row cannot drift. Screen
// recording is only offered in the own harness, so only it has a recorded variant.
/** The disclosure version an assessment in this environment is accepted under. */
export function resolveEnvironmentDisclosureVersion({
  environment,
  screenRecordingRequired,
}: ResolveEnvironmentDisclosureVersionInput): AssessmentDisclosureVersion {
  switch (environment) {
    case AssessmentEnvironment.Local:
      return AssessmentDisclosureVersion.V1;
    case AssessmentEnvironment.Workbench:
      return AssessmentDisclosureVersion.V2;
    case AssessmentEnvironment.OwnHarness:
      return screenRecordingRequired
        ? AssessmentDisclosureVersion.V10
        : AssessmentDisclosureVersion.V9;
  }
}
