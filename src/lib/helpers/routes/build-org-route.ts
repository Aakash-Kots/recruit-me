import type { OrgSection } from "@/lib/enums/organizations";
import { AppRoute } from "@/lib/enums/routes";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildOrgRouteInput = {
  slug: string;
  /** Omitted for the workspace overview. */
  section?: OrgSection;
};

type BuildOrgJoinRouteInput = {
  token: string;
};

type BuildOrgInvitationRouteInput = {
  invitationId: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The path of one workspace page. */
export function buildOrgRoute({ slug, section }: BuildOrgRouteInput): string {
  const root = `${AppRoute.OrgRoot}/${encodeURIComponent(slug)}`;
  return section === undefined ? root : `${root}/${section}`;
}

/** The path an open join link points at. */
export function buildOrgJoinRoute({ token }: BuildOrgJoinRouteInput): string {
  return `${AppRoute.OrgJoin}/${encodeURIComponent(token)}`;
}

/** The path an email-bound invitation points at. */
export function buildOrgInvitationRoute({
  invitationId,
}: BuildOrgInvitationRouteInput): string {
  return `${AppRoute.OrgInvitations}/${encodeURIComponent(invitationId)}`;
}
