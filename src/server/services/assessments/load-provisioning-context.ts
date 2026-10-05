import { eq } from "drizzle-orm";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentGithubNotLinkedError,
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
  AssessmentProvisioningError,
} from "@/lib/errors/assessments";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import { buildAssessmentRepositoryName } from "@/lib/helpers/assessments/build-repository-name";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { requireCodeAssessment } from "@/lib/helpers/assessments/require-code-assessment";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { toCandidateSuccessCriteria } from "@/lib/helpers/assessments/to-candidate-success-criteria";
import { toGithubAccountType } from "@/lib/helpers/github-app/to-account-type";
import type { AssessmentProvisioningContext } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  githubAccount,
  githubAppInstallation,
  roleAssessment,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAssessmentProvisioningContextInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Resolved once, before any GitHub call, so the workflow's later steps never
// re-read these tables. Requires the assessment to still be accepted: a run that
// starts after a cancel or a completed sibling has nothing to provision.
/** Everything the provisioning workflow needs to create and record a repository. */
export async function loadAssessmentProvisioningContext({
  assessmentId,
  database = db,
}: LoadAssessmentProvisioningContextInput): Promise<AssessmentProvisioningContext> {
  const [row] = await database
    .select()
    .from(assessment)
    .where(eq(assessment.id, assessmentId))
    .limit(1);
  if (!row) throw new AssessmentNotFoundError();
  if (row.status !== AssessmentStatus.Accepted) {
    throw new AssessmentInvalidTransitionError();
  }

  const [brief] = await database
    .select({
      title: roleAssessment.title,
      body: roleAssessment.body,
      templateRepositoryFullName: roleAssessment.templateRepositoryFullName,
    })
    .from(roleAssessment)
    .where(eq(roleAssessment.id, row.roleAssessmentId))
    .limit(1);
  if (!brief) throw new RoleAssessmentNotFoundError();

  const [installation] = await database
    .select({
      id: githubAppInstallation.id,
      installationId: githubAppInstallation.installationId,
      accountLogin: githubAppInstallation.accountLogin,
      accountType: githubAppInstallation.accountType,
    })
    .from(githubAppInstallation)
    .where(eq(githubAppInstallation.organizationId, row.organizationId))
    .limit(1);
  if (!installation) {
    throw new AssessmentProvisioningError(
      "This workspace has not connected a GitHub App installation",
    );
  }

  const [linked] = await database
    .select({ login: githubAccount.login })
    .from(githubAccount)
    .where(eq(githubAccount.candidateProfileId, row.candidateProfileId))
    .limit(1);
  if (!linked) throw new AssessmentGithubNotLinkedError();

  return {
    assessmentId,
    organizationId: row.organizationId,
    installationRowId: installation.id,
    installationId: installation.installationId,
    accountLogin: installation.accountLogin,
    accountType: toGithubAccountType(installation.accountType),
    candidateLogin: linked.login,
    repositoryName: buildAssessmentRepositoryName({
      briefTitle: brief.title,
      candidateLogin: linked.login,
      assessmentId,
    }),
    templateRepositoryFullName: brief.templateRepositoryFullName,
    briefTitle: brief.title,
    briefBody: brief.body,
    successCriteria: toCandidateSuccessCriteria(row.successCriteria),
    environment: requireCodeAssessment(row).environment,
    format: toAssessmentFormat(row.format),
    dueAt: row.dueAt?.toISOString() ?? null,
    startBy: row.startBy?.toISOString() ?? null,
    timeLimitMinutes: row.timeLimitMinutes,
    disclosureVersion: resolveDisclosureVersion(row.disclosureVersion),
  };
}
