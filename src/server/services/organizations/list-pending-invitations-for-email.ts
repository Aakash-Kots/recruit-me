import { and, asc, eq, gt, sql } from "drizzle-orm";
import { InvitationStatus } from "@/lib/enums/organizations";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import type { PendingInvitationSummary } from "@/lib/types/organizations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { invitation, organization, user } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPendingInvitationsForEmailInput = {
  email: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Case-insensitive to match the plugin's own acceptance check, so an invitation
// listed here is one the same person can actually accept.
/** Invitations waiting on the signed-in person, across every workspace. */
export async function listPendingInvitationsForEmail({
  email,
  database = db,
}: ListPendingInvitationsForEmailInput): Promise<PendingInvitationSummary[]> {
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
        sql`lower(${invitation.email}) = ${email.toLowerCase()}`,
        eq(invitation.status, InvitationStatus.Pending),
        gt(invitation.expiresAt, new Date()),
      ),
    )
    .orderBy(asc(invitation.createdAt));

  return rows.map((row) => ({ ...row, role: toOrganizationRole(row.role) }));
}
