import { OrganizationRole } from "@/lib/enums/organizations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Ownership is only ever handed out by an owner, whether by invitation or by
// promotion; the same list therefore drives both the form and the server check.
/** The roles an actor with this role may grant to someone else. */
export function toGrantableRoles(actorRole: OrganizationRole): OrganizationRole[] {
  return actorRole === OrganizationRole.Owner
    ? Object.values(OrganizationRole)
    : [OrganizationRole.Admin, OrganizationRole.Member];
}
