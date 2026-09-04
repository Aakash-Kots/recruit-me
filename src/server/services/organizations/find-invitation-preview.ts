import { eq } from "drizzle-orm";
import { InvitationStatus } from "@/lib/enums/organizations";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import type { InvitationPreview } from "@/lib/types/organizations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { invitation, organization, user } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindInvitationPreviewInput = {
  invitationId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Read directly rather than through the plugin's get-invitation endpoint, which
// refuses any viewer whose email differs — the very case the page has to name.
/** What the invitation page needs to pick a state, or null when unknown. */
export async function findInvitationPreview({
  invitationId,
  database = db,
}: FindInvitationPreviewInput): Promise<InvitationPreview | null> {
  const [row] = await database
    .select({
      id: invitation.id,
      organizationId: invitation.organizationId,
      organizationName: organization.name,
      organizationSlug: organization.slug,
      email: invitation.email,
      role: invitation.role,
      inviterName: user.name,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
    })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .innerJoin(user, eq(user.id, invitation.inviterId))
    .where(eq(invitation.id, invitationId))
    .limit(1);
  if (!row) return null;

  return {
    ...row,
    role: toOrganizationRole(row.role),
    status:
      Object.values(InvitationStatus).find((entry) => entry === row.status) ??
      InvitationStatus.Canceled,
  };
}
