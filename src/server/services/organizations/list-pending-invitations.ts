import { and, asc, eq, gt } from "drizzle-orm";
import { InvitationStatus } from "@/lib/enums/organizations";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import type { PendingInvitationSummary } from "@/lib/types/organizations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { invitation, organization, user } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPendingInvitationsInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Expiry is a time comparison rather than a status: the plugin never flips a
// pending invitation to expired, it only refuses one when it is answered.
/** Invitations a workspace has sent that can still be accepted. */
export async function listPendingInvitations({
  organizationId,
  actorUserId,
  database = db,
}: ListPendingInvitationsInput): Promise<PendingInvitationSummary[]> {
  await assertOrganizationMember({ organizationId, userId: actorUserId, database });

  const rows = await database
    .select({
      id: invitation.id,
      organizationId: invitation.organizationId,
      organizationName: organization.name,
      organizationSlug: organization.slug,
      email: invitation.email,
      role: invitation.role,
      inviterName: user.name,
      expiresAt: invitation.expiresAt,
    })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .innerJoin(user, eq(user.id, invitation.inviterId))
    .where(
      and(
        eq(invitation.organizationId, organizationId),
        eq(invitation.status, InvitationStatus.Pending),
        gt(invitation.expiresAt, new Date()),
      ),
    )
    .orderBy(asc(invitation.createdAt));

  return rows.map((row) => ({ ...row, role: toOrganizationRole(row.role) }));
}
