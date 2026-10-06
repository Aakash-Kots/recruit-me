import {
  WORKBENCH_FOLLOW_UP_GIT_PERMISSIONS,
  WORKBENCH_GIT_CREDENTIAL_USERNAME,
} from "@/lib/constants/workbench";
import { AssessmentGithubNotLinkedError } from "@/lib/errors/assessments";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import type { GitCredentialsResponse } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { createInstallationToken } from "@/server/github/app-auth";
import { findAssessmentGithubContext } from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintGitCredentialsInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Scoped read-only to the one repository of the authenticated assessment and
// minted per invocation: a follow-up box only ever reads.
/** The installation credentials a sandbox's credential helper hands to git. */
export async function mintGitCredentials({
  assessmentId,
  database = db,
}: MintGitCredentialsInput): Promise<GitCredentialsResponse> {
  const context = await findAssessmentGithubContext({ assessmentId, database });
  if (!context) throw new AssessmentGithubNotLinkedError();

  const { repositoryName } = splitRepositoryFullName(
    context.repository.fullName,
  );

  return {
    username: WORKBENCH_GIT_CREDENTIAL_USERNAME,
    password: await createInstallationToken({
      installationId: context.installationId,
      repositoryNames: [repositoryName],
      permissions: WORKBENCH_FOLLOW_UP_GIT_PERMISSIONS,
    }),
  };
}
