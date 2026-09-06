import { AssessmentProvisioningError } from "@/lib/errors/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentRepository } from "@/server/db/schema";
import type { AssessmentRepository } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordAssessmentRepositoryInput = {
  assessmentId: string;
  /** The `github_app_installation` row id, not GitHub's numeric installation id. */
  githubAppInstallationId: string;
  githubRepoId: string;
  fullName: string;
  htmlUrl: string;
  defaultBranch: string;
  candidateGithubLogin: string;
  baselineSha: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Idempotent on the assessment: a provisioning replay re-records the same
// repository rather than failing on the unique assessment id. baselineSha and
// status are left untouched on conflict — the baseline is the head before the
// candidate could push, and status may already have advanced past provisioned.
/** Record, or re-record, the repository provisioned for an assessment. */
export async function recordAssessmentRepository({
  assessmentId,
  githubAppInstallationId,
  githubRepoId,
  fullName,
  htmlUrl,
  defaultBranch,
  candidateGithubLogin,
  baselineSha,
  database = db,
}: RecordAssessmentRepositoryInput): Promise<AssessmentRepository> {
  const [row] = await database
    .insert(assessmentRepository)
    .values({
      assessmentId,
      installationId: githubAppInstallationId,
      githubRepoId,
      fullName,
      htmlUrl,
      defaultBranch,
      candidateGithubLogin,
      baselineSha,
    })
    .onConflictDoUpdate({
      target: assessmentRepository.assessmentId,
      set: {
        installationId: githubAppInstallationId,
        githubRepoId,
        fullName,
        htmlUrl,
        defaultBranch,
        candidateGithubLogin,
      },
    })
    .returning();
  if (!row) {
    throw new AssessmentProvisioningError(
      "Could not record the assessment repository",
    );
  }

  return row;
}
