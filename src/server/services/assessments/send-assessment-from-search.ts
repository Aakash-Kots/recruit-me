import { and, eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { LeadSource } from "@/lib/enums/leads";
import { RoleAssessmentNotFoundError, RoleNotFoundError } from "@/lib/errors/roles";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import type { CandidateLeadSummary, SearchAssessmentSent } from "@/lib/types/leads";
import { db, type DbOrTransaction } from "@/server/db/client";
import { lead } from "@/server/db/schema";
import { issueAssessment } from "@/server/services/assessments/issue-assessment";
import { createLead } from "@/server/services/leads/create-lead";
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
// never leaves a fresh lead behind. An existing lead is reused whatever its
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
      .select({ id: lead.id, status: lead.status })
      .from(lead)
      .where(
        and(
          eq(lead.organizationId, organizationId),
          eq(lead.roleId, roleId),
          eq(lead.candidateProfileId, candidateProfileId),
        ),
      )
      .limit(1);

    const leadSummary: CandidateLeadSummary = existing
      ? {
          leadId: existing.id,
          candidateProfileId,
          roleId,
          roleName: roleRow.name,
          status: toLeadStatus(existing.status),
        }
      : await createLead({
          organizationId,
          actorUserId,
          roleId,
          candidateProfileId,
          source: LeadSource.Search,
          database: transaction,
        });

    const assessment = await issueAssessment({
      organizationId,
      actorUserId,
      leadId: leadSummary.leadId,
      roleAssessmentId,
      dueAt,
      invitationExpiresAt,
      timeZone,
      database: transaction,
    });

    return { lead: leadSummary, assessment };
  });
}
