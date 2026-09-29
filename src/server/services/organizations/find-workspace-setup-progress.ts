import { and, eq, exists, inArray, sql, type SQL } from "drizzle-orm";
import { COMPANY_CONTEXT_SETUP_DONE_STATUSES } from "@/lib/constants/company-context";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { GithubInstallationStatus } from "@/lib/enums/github-app";
import { toWorkspaceMilestones } from "@/lib/helpers/onboarding/to-workspace-milestones";
import type { WorkspaceSetupProgress } from "@/lib/types/onboarding";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  companyDocument,
  organization,
  role,
  roleAssessment,
} from "@/server/db/schema";
import { findGithubInstallation } from "@/server/services/github-app/find-installation";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindWorkspaceSetupProgressInput = {
  organizationId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toBooleanColumn(condition: SQL): SQL<boolean> {
  return sql<boolean>`${condition}`.mapWith(Boolean);
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Runs on every workspace page through the layout, so each fact is an indexed
// `exists` probe in one round trip rather than a list. Ungated: milestones are
// facts about the workspace, and the layout has already proved membership.
/** Which setup milestones the workspace has reached, and whether GitHub and company context are in. */
export async function findWorkspaceSetupProgress({
  organizationId,
  database = db,
}: FindWorkspaceSetupProgressInput): Promise<WorkspaceSetupProgress> {
  const hasRoleAssessmentWithStatus = (status: RoleAssessmentStatus): SQL<boolean> =>
    toBooleanColumn(
      exists(
        database
          .select({ id: roleAssessment.id })
          .from(roleAssessment)
          .where(
            and(
              eq(roleAssessment.organizationId, organizationId),
              eq(roleAssessment.status, status),
            ),
          )
          .limit(1),
      ),
    );

  const [[flags], githubInstallation] = await Promise.all([
    database
      .select({
        hasRole: toBooleanColumn(
          exists(
            database
              .select({ id: role.id })
              .from(role)
              .where(eq(role.organizationId, organizationId))
              .limit(1),
          ),
        ),
        hasDraftAssessment: hasRoleAssessmentWithStatus(RoleAssessmentStatus.Draft),
        hasActiveAssessment: hasRoleAssessmentWithStatus(RoleAssessmentStatus.Active),
        hasSentAssessment: toBooleanColumn(
          exists(
            database
              .select({ id: assessment.id })
              .from(assessment)
              .where(eq(assessment.organizationId, organizationId))
              .limit(1),
          ),
        ),
        hasCompanyContext: toBooleanColumn(
          exists(
            database
              .select({ id: companyDocument.id })
              .from(companyDocument)
              .where(
                and(
                  eq(companyDocument.organizationId, organizationId),
                  inArray(companyDocument.status, [
                    ...COMPANY_CONTEXT_SETUP_DONE_STATUSES,
                  ]),
                ),
              )
              .limit(1),
          ),
        ),
      })
      .from(organization)
      .where(eq(organization.id, organizationId)),
    findGithubInstallation({ organizationId, database }),
  ]);

  return {
    milestones:
      flags === undefined ? [] : toWorkspaceMilestones(flags),
    isGithubConnected:
      githubInstallation?.status === GithubInstallationStatus.Active,
    hasCompanyContext: flags?.hasCompanyContext ?? false,
  };
}
