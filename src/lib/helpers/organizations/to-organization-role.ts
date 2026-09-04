import { OrganizationRole } from "@/lib/enums/organizations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The member table stores the role as text because the plugin writes it, so a
// value it invented would otherwise flow through the app as a fake enum.
/** Read a stored role back as the enum, treating anything unknown as a member. */
export function toOrganizationRole(value: string): OrganizationRole {
  return (
    Object.values(OrganizationRole).find((entry) => entry === value) ??
    OrganizationRole.Member
  );
}
