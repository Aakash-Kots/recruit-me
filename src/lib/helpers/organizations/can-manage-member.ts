import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrganizationRole } from "@/lib/enums/organizations";
import type { WorkspaceMemberRow } from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CanManageMemberInput = {
  viewerRole: OrganizationRole;
  viewerMemberId: string;
  member: WorkspaceMemberRow;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Mirrors the server's rules so the controls only appear where they would
// work: managers act on others, and only owners act on owners.
/** Whether the viewer may change or remove this member. */
export function canManageMember({
  viewerRole,
  viewerMemberId,
  member,
}: CanManageMemberInput): boolean {
  if (member.memberId === viewerMemberId) return false;
  if (!ORGANIZATION_MANAGER_ROLES.includes(viewerRole)) return false;
  return (
    viewerRole === OrganizationRole.Owner ||
    member.role !== OrganizationRole.Owner
  );
}
