import { and, eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RoleCandidateSource } from "@/lib/enums/role-candidates";
import { RoleAssessmentNotFoundError, RoleNotFoundError } from "@/lib/errors/roles";
import { toRoleCandidateStatus } from "@/lib/helpers/role-candidates/to-role-candidate-status";
import type { CandidateRoleSummary, SearchAssessmentSent } from "@/lib/types/role-candidates";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleCandidate } from "@/server/db/schema";
import { issueAssessment } from "@/server/services/assessments/issue-assessment";
import { createRoleCandidate } from "@/server/services/role-candidates/create-role-candidate";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import {
  findRoleAssessmentForOrganization,
  findRoleForOrganization,
} from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SendAssessmentFromSearchInput = {
  organizationId: string;
  actorUserId: string;
  candidateProfileId: string;
  roleAssessmentId: string;
  /** An absolute deadline chosen at issue; null lets acceptance derive it. */
  dueAt: Date | null;
  /** When the invitation stops being acceptable, before rounding to the hour. */
  invitationExpiresAt: Date;
  /** The sender's IANA zone, which every deadline is rounded in. */
  timeZone: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One transaction so a refused issue (assessment not active, one already open)
// never leaves a fresh role candidate behind. An existing role candidate is reused whatever its
// decision, since a role holds a candidate at most once.
/** Send a role assessment to a candidate found in search, adding them to its role if needed. */
export async function sendAssessmentFromSearch({
  organizationId,
  actorUserId,
  candidateProfileId,
  roleAssessmentId,
  dueAt,
  invitationExpiresAt,
  timeZone,
  database = db,
}: SendAssessmentFromSearchInput): Promise<SearchAssessmentSent> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    const hosted = await findRoleAssessmentForOrganization({
      organizationId,
      roleAssessmentId,
      database: transaction,
    });
    if (!hosted) throw new RoleAssessmentNotFoundError();
    const roleId = hosted.roleId;
    const roleRow = await findRoleForOrganization({
      organizationId,
      roleId,
      database: transaction,
    });
    if (!roleRow) throw new RoleNotFoundError();

    const [existing] = await transaction
      .select({ id: roleCandidate.id, status: roleCandidate.status })
      .from(roleCandidate)
      .where(
        and(
          eq(roleCandidate.organizationId, organizationId),
          eq(roleCandidate.roleId, roleId),
          eq(roleCandidate.candidateProfileId, candidateProfileId),
        ),
      )
      .limit(1);

    const roleCandidateSummary: CandidateRoleSummary = existing
      ? {
          roleCandidateId: existing.id,
          candidateProfileId,
          roleId,
          roleName: roleRow.name,
          status: toRoleCandidateStatus(existing.status),
        }
      : await createRoleCandidate({
          organizationId,
          actorUserId,
          roleId,
          candidateProfileId,
          source: RoleCandidateSource.Search,
          database: transaction,
        });

    const assessment = await issueAssessment({
      organizationId,
      actorUserId,
      roleCandidateId: roleCandidateSummary.roleCandidateId,
      roleAssessmentId,
      dueAt,
      invitationExpiresAt,
      timeZone,
      database: transaction,
    });

    return { roleCandidate: roleCandidateSummary, assessment };
  });
}
