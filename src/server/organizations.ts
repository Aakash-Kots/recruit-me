import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import type { OrganizationRole } from "@/lib/enums/organizations";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import type { WorkspaceContext } from "@/lib/types/organizations";
import { requireUser } from "@/server/auth";
import { findOrganizationBySlug } from "@/server/services/organizations/find-organization-by-slug";
import { findOrganizationMember } from "@/server/services/organizations/find-organization-member";

// /////////////////////////////////////////////
/* Workspace */
// /////////////////////////////////////////////

// Takes the slug as a bare string because React's cache keys on argument
// identity, and a fresh input object on every call would never hit.
//
// A non-member gets a 404 rather than a 403: an existing workspace is not
// something a stranger gets to confirm by guessing its URL.
/** Resolve the workspace in the URL and the viewer's membership, memoized per render. */
export const requireWorkspace = cache(
  async (slug: string): Promise<WorkspaceContext> => {
    const user = await requireUser();

    const organization = await findOrganizationBySlug({ slug });
    if (!organization) notFound();

    const membership = await findOrganizationMember({
      organizationId: organization.id,
      userId: user.id,
    });
    if (!membership) notFound();

    return {
      organizationId: organization.id,
      organizationName: organization.name,
      organizationSlug: organization.slug,
      memberId: membership.id,
      userId: user.id,
      role: toOrganizationRole(membership.role),
    };
  },
);

// A member who lacks the role is sent elsewhere rather than shown an error:
// they are inside the workspace, just not on this page of it. `deniedHref`
// names a nearer page they can see; without it they go to the workspace root.
/** The workspace context, redirecting members whose role is not allowed here. */
export async function requireWorkspaceRole(
  slug: string,
  allowedRoles: readonly OrganizationRole[],
  deniedHref?: string,
): Promise<WorkspaceContext> {
  const workspace = await requireWorkspace(slug);
  if (!allowedRoles.includes(workspace.role)) {
    redirect(deniedHref ?? buildOrgRoute({ slug }));
  }
  return workspace;
}
