import { AssessmentKind } from "@/lib/enums/assessments";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import { resolveRecordingConsent } from "@/lib/helpers/assessment-recordings/resolve-recording-consent";
import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";
import { resolveVisibilityDisclosure } from "@/lib/helpers/assessments/resolve-visibility-disclosure";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import { toCandidateSuccessCriteria } from "@/lib/helpers/assessments/to-candidate-success-criteria";
import { resolveSimulationCallRecordingConsent } from "@/lib/helpers/simulations/resolve-simulation-call-recording-consent";
import { resolveSimulationDisclosure } from "@/lib/helpers/simulations/resolve-simulation-disclosure";
import { toCandidateSimulationExercise } from "@/lib/helpers/simulations/to-candidate-simulation-exercise";
import type {
  CodeCandidateAssessmentFields,
  SimulationCandidateAssessmentFields,
  StoredCandidateKindColumns,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Each kind reads the shared disclosure and consent columns against its own
// versions. A simulation sends only the candidate projection of its exercise.
/** The candidate fields that differ by kind. */
export function toCandidateKindFields(
  row: StoredCandidateKindColumns,
): CodeCandidateAssessmentFields | SimulationCandidateAssessmentFields {
  const kindFields = toAssessmentKindFields(row);
  switch (kindFields.kind) {
    case AssessmentKind.Code:
      return {
        ...kindFields,
        // Before acceptance nothing is stamped, so the preview falls back to the
        // version this environment will be accepted under.
        disclosure: resolveVisibilityDisclosure(
          row.disclosureVersion ??
            resolveEnvironmentDisclosureVersion({
              environment: kindFields.environment,
              screenRecordingRequired: row.screenRecordingRequired,
            }),
        ),
        recordingConsent: row.screenRecordingRequired
          ? resolveRecordingConsent(row.recordingConsentVersion)
          : null,
        successCriteria: toCandidateSuccessCriteria(row.successCriteria),
      };
    case AssessmentKind.Simulation: {
      const [exercise] = row.exercises ?? [];
      if (!exercise) {
        throw new AssessmentKindMismatchError(
          "A job simulation must carry its exercise",
        );
      }
      return {
        ...kindFields,
        disclosure: resolveSimulationDisclosure(row.disclosureVersion),
        recordingConsent: resolveSimulationCallRecordingConsent(
          row.recordingConsentVersion,
        ),
        simulation: toCandidateSimulationExercise(exercise),
      };
    }
    default: {
      const unhandled: never = kindFields;
      throw new Error(`Unhandled assessment kind: ${String(unhandled)}`);
    }
  }
}
