import type {
  AssessmentProvisioningContext,
  AssessmentRepositoryProvisionResult,
  CommittedCaptureSettings,
} from "@/lib/types/assessments";
import { recordAssessmentRepository } from "@/server/services/assessments/record-assessment-repository";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordAssessmentRepositoryActivityInput = {
  context: AssessmentProvisioningContext;
  repository: AssessmentRepositoryProvisionResult;
  /** Head at provisioning: the templated repo's, or the seeded README commit. */
  baselineSha: string | null;
  /** The committed capture settings, for an own-harness repository; null elsewhere. */
  captureSettings: CommittedCaptureSettings | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The service is idempotent on the assessment id, so a replay re-records the same
// row rather than tripping its unique constraint.
/** Persist the provisioned repository row for one assessment. */
export async function executeRecordAssessmentRepositoryActivity({
  context,
  repository,
  baselineSha,
  captureSettings,
}: RecordAssessmentRepositoryActivityInput): Promise<void> {
  try {
    await recordAssessmentRepository({
      assessmentId: context.assessmentId,
      githubAppInstallationId: context.installationRowId,
      githubRepoId: repository.githubRepoId,
      fullName: repository.fullName,
      htmlUrl: repository.htmlUrl,
      defaultBranch: repository.defaultBranch,
      candidateGithubLogin: context.candidateLogin,
      baselineSha,
      captureSettings,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
