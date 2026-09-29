import { OrganizationRole } from "@/lib/enums/organizations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Longest workspace name accepted, in characters. */
export const ORGANIZATION_NAME_MAX_CHARACTERS = 80;

// Short enough to read in a URL bar beside the section that follows it.
/** Longest slug derived from a workspace name, in characters. */
export const ORGANIZATION_SLUG_MAX_CHARACTERS = 48;

// Every static segment that shares the /org prefix. A workspace whose slug
// matched one would be shadowed by that page and never reachable.
/** Slugs no workspace may take because a fixed route already owns them. */
export const ORGANIZATION_RESERVED_SLUGS: readonly string[] = [
  "new",
  "join",
  "invitations",
  "onboarding",
  "api",
  "settings",
  "members",
  "search",
  "roles",
  "leads",
  "role-candidates",
  "briefs",
];

/** How long an open join link stays usable when no expiry is chosen. */
export const ORGANIZATION_JOIN_LINK_DEFAULT_TTL_SECONDS = 604_800;

/** Longest expiry an open join link may be created with, in seconds. */
export const ORGANIZATION_JOIN_LINK_MAX_TTL_SECONDS = 2_592_000;

// Anyone holding the link can use it, so it may never hand out ownership.
/** Roles an open join link is allowed to grant. */
export const ORGANIZATION_JOIN_LINK_ROLES: readonly OrganizationRole[] = [
  OrganizationRole.Admin,
  OrganizationRole.Member,
];

/** Roles that may manage a workspace: rename it, invite, and change members. */
export const ORGANIZATION_MANAGER_ROLES: readonly OrganizationRole[] = [
  OrganizationRole.Owner,
  OrganizationRole.Admin,
];

/** Display copy for each role. */
export const ORGANIZATION_ROLE_LABELS: Record<OrganizationRole, string> = {
  [OrganizationRole.Owner]: "Owner",
  [OrganizationRole.Admin]: "Admin",
  [OrganizationRole.Member]: "Member",
};

/** One line on what each role can do, shown beside a role picker. */
export const ORGANIZATION_ROLE_DESCRIPTIONS: Record<OrganizationRole, string> = {
  [OrganizationRole.Owner]: "Everything, including promoting other owners",
  [OrganizationRole.Admin]: "Manage members and settings",
  [OrganizationRole.Member]: "Search and review candidates",
};

/** Shown when a workspace action never reached the server, so no result came back. */
export const WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE =
  "Couldn't reach the server. Check your connection and try again.";

/** Most items the overview's "Your move" section lists before summarising the rest. */
export const OVERVIEW_ATTENTION_LIMIT = 8;

/** Most assessments the overview's "Waiting on candidates" section lists before summarising the rest. */
export const OVERVIEW_WAITING_LIMIT = 5;

/** Days an item can wait on the workspace before the overview flags the wait as stale. */
export const OVERVIEW_STALE_WAIT_DAYS = 3;

/** Most open roles the overview lists before pointing at the full page. */
export const OVERVIEW_OPEN_ROLES_LIMIT = 5;

/** Most members the overview's aside lists before pointing at Settings. */
export const OVERVIEW_MEMBERS_LIMIT = 6;
