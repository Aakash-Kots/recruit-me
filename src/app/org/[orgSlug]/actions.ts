"use server";
import { headers } from "next/headers";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import { toGrantableRoles } from "@/lib/helpers/organizations/to-grantable-roles";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import {
  createJoinLinkSchema,
  invitationIdSchema,
  inviteMemberSchema,
  joinLinkIdSchema,
  organizationIdSchema,
  organizationMemberSchema,
  updateMemberRoleSchema,
  updateOrganizationSchema,
} from "@/lib/schemas";
import type { PendingInvitationSummary } from "@/lib/types/organizations";
import { createAuthenticatedAction } from "@/server/action-helpers";
import { auth } from "@/server/auth-config";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { createJoinLink } from "@/server/services/organizations/create-join-link";
import { translateInvitationError } from "@/server/services/organizations/helpers";
import { listPendingInvitations } from "@/server/services/organizations/list-pending-invitations";
import { removeMember } from "@/server/services/organizations/remove-member";
import { revokeJoinLink } from "@/server/services/organizations/revoke-join-link";
import { updateMemberRole } from "@/server/services/organizations/update-member-role";
import { updateOrganization } from "@/server/services/organizations/update-organization";

// /////////////////////////////////////////////
/* Actions */
// /////////////////////////////////////////////

/** Rename the workspace; the slug is fixed for life. */
export const updateWorkspace = createAuthenticatedAction({
  schema: updateOrganizationSchema,
  handler: ({ input, user }) =>
    updateOrganization({
      organizationId: input.organizationId,
      actorUserId: user.id,
      name: input.name,
    }),
});

// The plugin checks that the actor may invite, not which role they hand out,
// so the owner-only rule for granting ownership has to be enforced here.
/** Send an email-bound invitation and return the refreshed pending list. */
export const inviteMember = createAuthenticatedAction({
  schema: inviteMemberSchema,
  handler: async ({ input, user }): Promise<PendingInvitationSummary[]> => {
    const actor = await assertOrganizationRole({
      organizationId: input.organizationId,
      userId: user.id,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
    });
    const grantableRoles = toGrantableRoles(toOrganizationRole(actor.role));
    if (!grantableRoles.includes(input.role)) {
      throw new OrganizationRoleRequiredError();
    }

    await translateInvitationError(async () => {
      await auth.api.createInvitation({
        body: {
          email: input.email,
          role: input.role,
          organizationId: input.organizationId,
        },
        headers: await headers(),
      });
    });

    return listPendingInvitations({
      organizationId: input.organizationId,
      actorUserId: user.id,
    });
  },
});

/** Withdraw an invitation that has not been answered. */
export const cancelInvitation = createAuthenticatedAction({
  schema: invitationIdSchema,
  handler: async ({ input }): Promise<void> => {
    await translateInvitationError(async () => {
      await auth.api.cancelInvitation({
        body: { invitationId: input.invitationId },
        headers: await headers(),
      });
    });
  },
});

/** Change a member's role. */
export const changeMemberRole = createAuthenticatedAction({
  schema: updateMemberRoleSchema,
  handler: async ({ input, user }) => {
    const updated = await updateMemberRole({
      organizationId: input.organizationId,
      actorUserId: user.id,
      memberId: input.memberId,
      role: input.role,
    });
    return toOrganizationRole(updated.role);
  },
});

/** Remove someone else from the workspace. */
export const removeWorkspaceMember = createAuthenticatedAction({
  schema: organizationMemberSchema,
  handler: ({ input, user }) =>
    removeMember({
      organizationId: input.organizationId,
      actorUserId: user.id,
      memberId: input.memberId,
    }),
});

/** Leave the workspace, unless that would leave it without an owner. */
export const leaveWorkspace = createAuthenticatedAction({
  schema: organizationIdSchema,
  handler: async ({ input, user }): Promise<void> => {
    const membership = await assertOrganizationMember({
      organizationId: input.organizationId,
      userId: user.id,
    });
    await removeMember({
      organizationId: input.organizationId,
      actorUserId: user.id,
      memberId: membership.id,
    });
  },
});

/** Mint an open join link for the workspace. */
export const createWorkspaceJoinLink = createAuthenticatedAction({
  schema: createJoinLinkSchema,
  handler: ({ input, user }) =>
    createJoinLink({
      organizationId: input.organizationId,
      actorUserId: user.id,
      role: input.role,
      expiresInSeconds: input.expiresInSeconds,
    }),
});

/** Stop a join link admitting anyone else. */
export const revokeWorkspaceJoinLink = createAuthenticatedAction({
  schema: joinLinkIdSchema,
  handler: ({ input, user }) =>
    revokeJoinLink({
      organizationId: input.organizationId,
      actorUserId: user.id,
      joinLinkId: input.joinLinkId,
    }),
});
