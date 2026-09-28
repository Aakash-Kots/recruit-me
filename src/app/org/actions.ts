"use server";
import { headers } from "next/headers";
import { UserPrimaryIntent } from "@/lib/enums/onboarding";
import { OrganizationRole } from "@/lib/enums/organizations";
import {
  createOrganizationSchema,
  invitationIdSchema,
  joinLinkTokenSchema,
} from "@/lib/schemas";
import type { WorkspaceSummary } from "@/lib/types/organizations";
import { createAuthenticatedAction } from "@/server/action-helpers";
import { auth } from "@/server/auth-config";
import { setPrimaryIntentIfUnset } from "@/server/services/onboarding/set-primary-intent-if-unset";
import { acceptJoinLink } from "@/server/services/organizations/accept-join-link";
import { createOrganization } from "@/server/services/organizations/create-organization";
import {
  toWorkspaceSummary,
  translateInvitationError,
} from "@/server/services/organizations/helpers";

// /////////////////////////////////////////////
/* Actions */
// /////////////////////////////////////////////

/** Create a workspace owned by the caller and return where it lives. */
export const createWorkspace = createAuthenticatedAction({
  schema: createOrganizationSchema,
  handler: async ({ input, user }): Promise<WorkspaceSummary> => {
    const organization = await createOrganization({
      name: input.name,
      ownerUserId: user.id,
    });
    return toWorkspaceSummary({ organization, role: OrganizationRole.Owner });
  },
});

/** Join the workspace behind an open link with the role the link grants. */
export const joinWorkspace = createAuthenticatedAction({
  schema: joinLinkTokenSchema,
  handler: ({ input, user }) =>
    acceptJoinLink({ token: input.token, userId: user.id }),
});

// Both answers go through the plugin, which owns the invitation lifecycle and
// checks that the signed-in email is the one the invitation was sent to.
/** Accept an email-bound invitation as the person it was addressed to. */
export const acceptWorkspaceInvitation = createAuthenticatedAction({
  schema: invitationIdSchema,
  handler: async ({ input, user }): Promise<void> => {
    await translateInvitationError(async () => {
      await auth.api.acceptInvitation({
        body: { invitationId: input.invitationId },
        headers: await headers(),
      });
    });
    await setPrimaryIntentIfUnset({
      userId: user.id,
      intent: UserPrimaryIntent.Hiring,
    });
  },
});

/** Turn an email-bound invitation down. */
export const declineWorkspaceInvitation = createAuthenticatedAction({
  schema: invitationIdSchema,
  handler: async ({ input }): Promise<void> => {
    await translateInvitationError(async () => {
      await auth.api.rejectInvitation({
        body: { invitationId: input.invitationId },
        headers: await headers(),
      });
    });
  },
});
